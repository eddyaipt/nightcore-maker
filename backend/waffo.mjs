/**
 * Waffo (Pancake) payments for the site's Worker.
 *
 * The owner's connected payment platform is Waffo, so the Worker talks to
 * Waffo's own API with the owner's merchant credentials: it creates a hosted
 * checkout session for a tier, and verifies the signed events Waffo sends back
 * to /api/pay/webhook. Nothing here runs in the browser.
 *
 * Credentials: PAYMENT_MERCHANT_ID / PAYMENT_PRIVATE_KEY (live), falling back
 * to PAYMENT_TEST_MERCHANT_ID / PAYMENT_TEST_PRIVATE_KEY while the site only
 * has the platform's test credentials. Both are Worker secrets, never vars.
 *
 * Products: one Waffo subscription product per tier, tagged in Waffo with
 * shipsite_project_id / shipsite_tier_id. Their ids are recorded per tier in
 * wrangler.toml ([env.preview.vars] / [env.production.vars] as
 * WAFFO_PRODUCT_<TIER>) because a test product and a live product are
 * different ids.
 */

import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";

export const WAFFO_TIERS = ["plus", "plus-annual", "studio", "studio-annual"];

const PRODUCT_VAR = {
  plus: "WAFFO_PRODUCT_PLUS",
  "plus-annual": "WAFFO_PRODUCT_PLUS_ANNUAL",
  studio: "WAFFO_PRODUCT_STUDIO",
  "studio-annual": "WAFFO_PRODUCT_STUDIO_ANNUAL",
};

export function waffoCredentials(env) {
  const merchantId =
    env.PAYMENT_MERCHANT_ID || env.PAYMENT_TEST_MERCHANT_ID || "";
  const privateKey =
    env.PAYMENT_PRIVATE_KEY || env.PAYMENT_TEST_PRIVATE_KEY || "";
  const testMode =
    !env.PAYMENT_MERCHANT_ID && Boolean(env.PAYMENT_TEST_MERCHANT_ID);
  return { merchantId, privateKey, testMode, ready: Boolean(merchantId && privateKey) };
}

export function waffoClient(env) {
  const { merchantId, privateKey, ready } = waffoCredentials(env);
  if (!ready) return null;
  return new WaffoPancake({ merchantId, privateKey });
}

export function waffoProductId(env, tier) {
  const name = PRODUCT_VAR[tier];
  if (!name) return "";
  return String(env[name] || "");
}

/**
 * Create a hosted checkout session for one tier and return its URL.
 * Anonymous mode: the visitor has no account on the site, so Waffo's checkout
 * page collects their billing details. The price and period are the product's
 * own stored price, so what the customer is charged is what the pricing page
 * says.
 */
export async function waffoCheckout(env, tier, buyer = {}) {
  const creds = waffoCredentials(env);
  if (!creds.ready) return { error: "payments_not_configured" };
  const productId = waffoProductId(env, tier);
  if (!productId) return { error: "tier_not_configured" };
  const client = waffoClient(env);
  const origin = String(buyer.origin || "").replace(/\/$/, "");
  const successUrl =
    `${origin}/api/pay/return?state=success&plan=${encodeURIComponent(tier)}`;
  const metadata = {
    tier_id: tier,
    shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
  };
  if (buyer.accountId) metadata.account_id = buyer.accountId;
  try {
    /* A signed-in buyer's account travels with the session so the webhook can
       put the plan on that account. */
    let session = null;
    const authenticated = client.checkout && client.checkout.authenticated;
    if (authenticated && typeof authenticated.create === "function" && buyer.accountId) {
      session = await authenticated.create({
        productId,
        currency: "USD",
        successUrl,
        buyerIdentity: {
          email: buyer.email || undefined,
          externalId: buyer.accountId,
        },
        metadata,
      });
    } else {
      session = await client.checkout.anonymous.create({
        productId,
        currency: "USD",
        language: "en-US",
        successUrl,
        metadata,
      });
    }
    const url = session && (session.checkoutUrl || session.url);
    if (!url) return { error: "checkout_unavailable" };
    return { url, sessionId: session.sessionId || session.id || null };
  } catch (err) {
    return { error: "checkout_failed", detail: describe(err) };
  }
}

function describe(err) {
  if (!err) return "unknown error";
  const first =
    err.errors && err.errors.length ? err.errors[0] : null;
  const message = (first && (first.message || first.code)) || err.message;
  return String(message || err).slice(0, 300);
}

/** Verify a Waffo event signature and return the event, or null. */
export function verifyWaffoEvent(rawBody, signature) {
  if (!rawBody || !signature) return null;
  try {
    const event = verifyWebhook(rawBody, signature);
    if (!event || !event.eventType) return null;
    return event;
  } catch {
    return null;
  }
}

/** The tier a Waffo event belongs to, from the product it carries. */
export function tierForProductId(env, productId) {
  if (!productId) return "";
  for (const tier of WAFFO_TIERS) {
    if (waffoProductId(env, tier) === productId) return tier;
  }
  const meta =
    (env.WAFFO_PRODUCT_TIERS && String(env.WAFFO_PRODUCT_TIERS)) || "";
  for (const pair of meta.split(",")) {
    const [id, tier] = pair.split(":").map((v) => (v || "").trim());
    if (id && tier && id === productId) return tier;
  }
  return "";
}
