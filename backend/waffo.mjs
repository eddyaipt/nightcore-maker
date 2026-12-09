/**
 * Waffo, the owner's payment platform, over its own REST API from the Worker.
 *
 * Ported from @waffo/pancake-ts's signing and verification code (the same
 * canonical request, the same X-Merchant-Id / X-Timestamp / X-Signature
 * headers, the same X-Waffo-Signature webhook header) so the Worker needs no
 * Node built-ins: RSA-SHA256 runs on WebCrypto, which is all a Worker has.
 *
 * Keys: the owner's live merchant pair (PAYMENT_MERCHANT_ID +
 * PAYMENT_PRIVATE_KEY) sells for real; the test pair
 * (PAYMENT_TEST_MERCHANT_ID + PAYMENT_TEST_PRIVATE_KEY) runs the same store in
 * Waffo's test environment, which is what the preview sells with.
 */
import { TEST_PUBLIC_KEY, PROD_PUBLIC_KEY } from "./waffo-webhook-keys.mjs";

const BASE_URL = "https://api.waffo.ai";
const TOLERANCE_SECONDS = 300;

/** The live pair when the owner bound it, else the test pair, else null. */
export function waffoCredentials(env) {
  /* This site's own Waffo store: checkout and product lookup go to it and to
     no other store the merchant account may hold (owner rule P25). */
  const storeId = String(env.WAFFO_STORE_ID || "");
  if (env.PAYMENT_MERCHANT_ID && env.PAYMENT_PRIVATE_KEY) {
    return {
      merchantId: env.PAYMENT_MERCHANT_ID,
      privateKey: env.PAYMENT_PRIVATE_KEY,
      storeId,
      environment: "prod",
    };
  }
  if (env.PAYMENT_TEST_MERCHANT_ID && env.PAYMENT_TEST_PRIVATE_KEY) {
    return {
      merchantId: env.PAYMENT_TEST_MERCHANT_ID,
      privateKey: env.PAYMENT_TEST_PRIVATE_KEY,
      storeId,
      environment: "test",
    };
  }
  return null;
}

function bytesFromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function base64FromBytes(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function derFromPem(pem) {
  return bytesFromBase64(String(pem).replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
}

async function signingKey(privateKey) {
  const der = derFromPem(privateKey);
  return crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

/** The four headers a Waffo action call needs. */
async function signedHeaders(credentials, path, body) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const canonical = `POST\n${path}\n${timestamp}\n${base64FromBytes(digest)}`;
  const key = await signingKey(credentials.privateKey);
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    new TextEncoder().encode(canonical),
  );
  return {
    "X-Merchant-Id": credentials.merchantId,
    "X-Timestamp": timestamp,
    "X-Signature": base64FromBytes(signature),
    "X-Environment": credentials.environment,
  };
}

/** Waffo answers an action with an envelope; the session is the data inside it. */
function unwrap(payload) {
  let value = payload;
  for (let depth = 0; depth < 3; depth += 1) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    if (value.sessionId || value.checkoutUrl) return value;
    const next = value.data ?? value.result ?? value.payload;
    if (!next) return value;
    value = next;
  }
  return value && typeof value === "object" ? value : {};
}

/**
 * Open a hosted checkout for one product and return where to send the buyer.
 * `externalId` comes back on the order, which is how the webhook knows the plan.
 */
export async function createCheckoutSession(credentials, params) {
  const path = "/v1/actions/checkout/create-session";
  const body = JSON.stringify({
    productId: params.productId,
    currency: "USD",
    successUrl: params.successUrl,
    cancelUrl: params.cancelUrl,
    orderMerchantExternalId: params.externalId,
    /* Scoped to this site's own store, never the merchant's first store. */
    ...(params.storeId ? { storeId: params.storeId } : {}),
    ...(params.buyerEmail ? { buyerEmail: params.buyerEmail } : {}),
  });
  const response = await fetch(BASE_URL + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(await signedHeaders(credentials, path, body)) },
    body,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`waffo checkout ${response.status}: ${text.slice(0, 300)}`);
  }
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error("waffo checkout answered with no JSON");
  }
  const session = unwrap(payload);
  return {
    sessionId: String(session.sessionId ?? session.checkoutSessionId ?? ""),
    checkoutUrl: String(session.checkoutUrl ?? session.url ?? ""),
  };
}

/**
 * Read this store's recent subscription orders over Waffo's GraphQL endpoint
 * (POST /v1/graphql, the same signed headers the action calls use). Used by the
 * return-path purchase confirmation: when the webhook is missing or late, the
 * completed order is still there to be read. Never grants anything by itself —
 * the caller matches the paid order to the account first.
 */
export async function querySubscriptionOrders(credentials, limit = 50) {
  const path = "/v1/graphql";
  const body = JSON.stringify({
    query: `query RecentSubscriptionOrders($storeId: String!, $limit: Int) {
      subscriptionOrders(storeId: $storeId, limit: $limit) {
        id
        status
        buyerEmail
        orderMerchantExternalId
        subscriptionProduct { id name }
        createdAt
      }
    }`,
    variables: { storeId: credentials.storeId, limit },
  });
  const response = await fetch(BASE_URL + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(await signedHeaders(credentials, path, body)) },
    body,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`waffo graphql ${response.status}: ${text.slice(0, 300)}`);
  }
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error("waffo graphql answered with no JSON");
  }
  const data = payload?.data ?? payload;
  const orders = data?.subscriptionOrders ?? data?.orders ?? [];
  return Array.isArray(orders) ? orders : [];
}

function parseSignatureHeader(header) {
  const out = {};
  for (const part of String(header || "").split(",")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    out[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return out;
}

async function verifyWith(pem, signatureInput, signature) {
  const key = await crypto.subtle.importKey(
    "spki",
    derFromPem(pem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    bytesFromBase64(signature),
    new TextEncoder().encode(signatureInput),
  );
}

/**
 * Check a delivery against the key of this environment: a test delivery can
 * never unlock a plan the live store did not sell.
 */
export async function verifyWaffoWebhook(rawBody, signatureHeader, env) {
  const credentials = waffoCredentials(env);
  const { t, v1 } = parseSignatureHeader(signatureHeader);
  if (!t || !v1) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > TOLERANCE_SECONDS) return false;
  const signatureInput = `${t}.${rawBody}`;
  const key = credentials && credentials.environment === "prod" ? PROD_PUBLIC_KEY : TEST_PUBLIC_KEY;
  try {
    return await verifyWith(key, signatureInput, v1);
  } catch {
    return false;
  }
}

/** The plan an order was for: our own external id first, the product as a fallback. */
export function planFromOrder(data, productPlans) {
  const external = String(data?.orderMerchantExternalId ?? data?.merchantExternalId ?? "");
  if (external && productPlans[external]) return productPlans[external];
  const productId = String(data?.productId ?? data?.product?.id ?? "");
  for (const [plan, id] of Object.entries(productPlans)) {
    if (id && id === productId) return plan;
  }
  return "";
}
