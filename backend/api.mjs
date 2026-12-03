import {
  waffoCheckout,
  waffoCredentials,
  verifyWaffoEvent,
  tierForProductId,
} from "./waffo.mjs";

/**
 * The site's API. worker.mjs imports `handleApi` and calls it before the asset
 * layer, so every /api/... route is answered here.
 *
 * Nothing in this module accepts audio: a nightcore is rendered in the
 * visitor's browser, and a saved setup is a name and three numbers. The only
 * things stored are the setups, the sessions behind Google sign-in, the plan a
 * payment granted, and the messages the contact form sends.
 */

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

const SESSION_COOKIE = "nc_session";
const OAUTH_STATE_COOKIE = "nc_oauth_state";
const SESSION_DAYS = 30;

/** Every plan the pricing page sells, with what each one gives. */
const PLANS = [
  {
    id: "free",
    name: "Free",
    amount_usd: 0,
    period: "month",
    entitlements: [
      "30 songs a month, one at a time, rendered in your browser",
      "1 song in one batch",
      "Files up to 15 minutes",
      "Whole-song WAV and 320 kbps MP3 download",
      "No saved setups, no treble lift",
    ],
  },
  {
    id: "plus",
    name: "Plus",
    amount_usd: 6.99,
    period: "month",
    entitlements: [
      "60 songs a month, one at a time",
      "20 saved setups",
      "Light treble lift at export",
      "Files up to 20 minutes",
      "1 song in one batch",
    ],
  },
  {
    id: "plus-annual",
    name: "Plus, yearly",
    amount_usd: 69,
    period: "year",
    entitlements: [
      "60 songs a month, one at a time",
      "20 saved setups",
      "Light treble lift at export",
      "Files up to 20 minutes",
      "1 song in one batch",
    ],
  },
  {
    id: "studio",
    name: "Studio",
    amount_usd: 12.99,
    period: "month",
    entitlements: [
      "200 songs a month in your browser",
      "100 saved setups",
      "Light treble lift at export",
      "Files up to 30 minutes",
      "20 songs in one batch",
    ],
  },
  {
    id: "studio-annual",
    name: "Studio, yearly",
    amount_usd: 129,
    period: "year",
    entitlements: [
      "200 songs a month in your browser",
      "100 saved setups",
      "Light treble lift at export",
      "Files up to 30 minutes",
      "20 songs in one batch",
    ],
  },
];

/* The pricing contract's own numbers, per tier, exactly as lib/plans.ts holds them. */
const TIER_LIMITS = {
  free: { songsPerMonth: 30, setups: 0, batch: 1, treble: false, maxMinutes: 15 },
  plus: { songsPerMonth: 60, setups: 20, batch: 1, treble: true, maxMinutes: 20 },
  studio: { songsPerMonth: 200, setups: 100, batch: 20, treble: true, maxMinutes: 30 },
};

function tierOf(planId) {
  const id = String(planId || "free");
  if (id.startsWith("studio")) return "studio";
  if (id.startsWith("plus")) return "plus";
  return "free";
}

function planById(id) {
  return PLANS.find((plan) => plan.id === id) || null;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

function redirect(location, status = 303, extraHeaders = {}) {
  return new Response(null, {
    status,
    headers: { location, "cache-control": "no-store", ...extraHeaders },
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function wantsHtml(request) {
  /* A visitor following a link gets a page; only a caller that asks for JSON
     (?format=json or Accept: application/json) gets JSON. */
  const accept = String(request.headers.get("accept") || "");
  if (accept.includes("application/json")) return false;
  try {
    if (new URL(request.url).searchParams.get("format") === "json") return false;
  } catch {
    /* an unparsable URL is still a navigation */
  }
  return true;
}

/**
 * The site launches before accounts and payments are connected. A visitor who
 * follows a link to one of those routes gets a page in words, never raw JSON.
 */
function humanPage(title, body, links = [], status = 200) {
  const anchors = links
    .map(([label, href]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`)
    .join("\n        ");
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>${escapeHtml(title)} | Nightcore Maker</title>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; padding: 48px 20px; background: #0c1220; color: #eef3f8;
        font: 17px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
      main { max-width: 46rem; margin: 0 auto; }
      h1 { font-size: clamp(26px, 4vw, 34px); line-height: 1.15; margin: 0 0 12px; }
      p { margin: 0 0 20px; color: #a9b7cc; }
      a { display: inline-block; min-height: 44px; margin: 0 16px 8px 0; padding: 10px 18px;
        border-radius: 10px; border: 1px solid #4a5d7e; color: #eef3f8; text-decoration: none; }
      a:first-of-type { background: #ff5a1f; border-color: #ff5a1f; color: #101010; font-weight: 600; }
    </style>
  </head>
  <body>
    <main>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(body)}</p>
      ${anchors}
    </main>
  </body>
</html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function siteOrigin(request) {
  const url = new URL(request.url);
  return url.origin;
}

function randomHex(bytes) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (value) => value.toString(16).padStart(2, "0")).join("");
}

function cookieValue(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
}

function sessionCookie(token, maxAge) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  return parts.join("; ");
}

function isoIn(ms) {
  return new Date(Date.now() + ms).toISOString();
}

/* ------------------------------------------------------------------- events */

const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;

/** The few props an event may carry: short flat values, never a file or a name. */
function eventProps(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  let kept = 0;
  for (const [key, raw] of Object.entries(value)) {
    if (kept >= 12 || !EVENT_NAME.test(key)) continue;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      out[key] = Math.round(raw * 100) / 100;
    } else if (typeof raw === "boolean") {
      out[key] = raw;
    } else if (typeof raw === "string") {
      out[key] = raw.slice(0, 120);
    } else {
      continue;
    }
    kept += 1;
  }
  return out;
}

async function handleEvents(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const name = typeof body?.name === "string" ? body.name : "";
  if (!EVENT_NAME.test(name)) return json({ error: "invalid_name" }, 400);
  if (!env.DB) return json({ error: "db_unavailable" }, 503);

  const path = String(body?.path || "/").slice(0, 200) || "/";
  const props = eventProps(body?.props);
  const now = new Date().toISOString();
  const visitor = String(
    request.headers.get("x-shipsite-qa-visit") ||
      request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-forwarded-for") ||
      "unknown",
  ).slice(0, 64);
  const key = "evt_" + Math.abs(hashString(visitor)).toString(16);

  try {
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM shipsite_event_rate WHERE visitor_key = ? AND at > ?",
    )
      .bind(key, new Date(Date.now() - 60_000).toISOString())
      .first();
    if (recent && Number(recent.n) >= 120) return json({ error: "rate_limited" }, 429);
    await env.DB.prepare("INSERT INTO shipsite_event_rate (visitor_key, at) VALUES (?, ?)")
      .bind(key, now)
      .run();
  } catch {
    // A rate table that is missing must not lose the event.
  }

  const id = "evt_" + randomHex(8);
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(id, name, path, JSON.stringify(props), now)
      .run();
  } catch (error) {
    console.error("event insert failed", error);
  }

  // Rows older than 90 days go as the door is used: no cron, no scheduler.
  if (Math.random() < 0.02) {
    try {
      await env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?")
        .bind(new Date(Date.now() - 90 * 86_400_000).toISOString())
        .run();
      await env.DB.prepare("DELETE FROM shipsite_event_rate WHERE at < ?")
        .bind(new Date(Date.now() - 86_400_000).toISOString())
        .run();
    } catch {
      /* pruning is best effort */
    }
  }

  return json({ ok: true, id }, 202);
}

/* ------------------------------------------------------------------ contact */

async function handleContact(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB) return json({ error: "db_unavailable" }, 503);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const email = String(body?.email || "").trim().slice(0, 320);
  const message = String(body?.message || "").trim().slice(0, 5000);
  const name = String(body?.name || "").trim().slice(0, 120);
  const path = String(body?.path || "/contact/").slice(0, 200);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400);
  if (message.length < 2) return json({ error: "message_required" }, 400);

  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown";
  const key = randomHex(8) + Math.abs(hashString(ip)).toString(16);
  try {
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM contact_rate WHERE key = ? AND at > ?",
    )
      .bind(key, new Date(Date.now() - 3600_000).toISOString())
      .first();
    if (recent && Number(recent.n) >= 5) return json({ error: "rate_limited" }, 429);
    await env.DB.prepare("INSERT INTO contact_rate (key, at) VALUES (?, ?)")
      .bind(key, new Date().toISOString())
      .run();
  } catch {
    // A rate-limit table that is missing must not lose the message.
  }

  const id = "msg_" + randomHex(8);
  const payload = JSON.stringify({ name, email, message });
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(id, path, payload, new Date().toISOString())
      .run();
  } catch (error) {
    console.error("contact insert failed", error);
    return json({ error: "store_failed" }, 500);
  }
  return json({ stored: true, id }, 201);
}

function hashString(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return hash;
}

/* -------------------------------------------------------------------- auth */

function googleConfigured(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function paymentsConfigured(env) {
  const provider = String(env.PAYMENT_PROVIDER || "").toLowerCase();
  if (provider === "waffo") return waffoCredentials(env).ready;
  return Boolean(env.PAYMENT_PROVIDER && (env.PAYMENT_SECRET_KEY || env.PAYMENT_API_KEY));
}

async function currentSession(request, env) {
  if (!env.DB) return null;
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;
  try {
    const row = await env.DB.prepare(
      "SELECT s.token, s.expires_at, a.id AS account_id, a.email, a.name FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token = ?",
    )
      .bind(token)
      .first();
    if (!row) return null;
    if (Date.parse(row.expires_at) < Date.now()) return null;
    return row;
  } catch {
    return null;
  }
}

async function planFor(env, accountId) {
  if (!env.DB || !accountId) return "free";
  try {
    const row = await env.DB.prepare(
      "SELECT tier_id, period_end FROM subscriptions WHERE account_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1",
    )
      .bind(accountId)
      .first();
    if (!row) return "free";
    if (row.period_end && Date.parse(row.period_end) < Date.now()) return "free";
    return String(row.tier_id || "free");
  } catch {
    return "free";
  }
}

async function handleGoogleStart(request, env) {
  if (!googleConfigured(env)) {
    if (wantsHtml(request)) {
      return humanPage(
        "Sign-in opens with the paid plans",
        "Nightcore Maker launches free first: the tool on the home page needs no account, and no sign-in client is connected yet. Everything the free lane promises works without one, and accounts open here once sign-in is switched on.",
        [
          ["Make a nightcore", "/"],
          ["See the plans", "/pricing/"],
          ["Read the account page", "/account/"],
        ],
        200,
      );
    }
    return json({ error: "sign_in_not_configured" }, 503);
  }
  const state = randomHex(16);
  const redirectUri = `${siteOrigin(request)}/api/auth/google/callback`;
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("prompt", "select_account");
  const cookie = [
    `${OAUTH_STATE_COOKIE}=${state}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Max-Age=600",
  ].join("; ");
  return redirect(authorize.toString(), 302, { "set-cookie": cookie });
}

async function handleGoogleCallback(request, env) {
  if (!googleConfigured(env)) return redirect("/login/?state=signin_unavailable");
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== cookieValue(request, OAUTH_STATE_COOKIE)) {
    return redirect("/login/?state=signin_failed");
  }
  if (!env.DB) return redirect("/login/?state=signin_failed");
  const redirectUri = `${siteOrigin(request)}/api/auth/google/callback`;

  let profile = null;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return redirect("/login/?state=signin_failed");
    const tokens = await tokenResponse.json();
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    if (!profileResponse.ok) return redirect("/login/?state=signin_failed");
    profile = await profileResponse.json();
  } catch {
    return redirect("/login/?state=signin_failed");
  }

  const email = String(profile?.email || "").toLowerCase();
  if (!email) return redirect("/login/?state=signin_failed");

  const now = new Date().toISOString();
  let account = await env.DB.prepare("SELECT id, email, name FROM accounts WHERE email = ?")
    .bind(email)
    .first();
  if (!account) {
    const id = "acc_" + randomHex(8);
    await env.DB.prepare("INSERT INTO accounts (id, email, name, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, email, String(profile?.name || ""), now)
      .run();
    account = { id, email, name: String(profile?.name || "") };
  }

  const token = randomHex(24);
  await env.DB.prepare(
    "INSERT INTO sessions (token, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(token, account.id, now, isoIn(SESSION_DAYS * 86400_000))
    .run();

  return redirect("/account/", 303, {
    "set-cookie": sessionCookie(token, SESSION_DAYS * 86400),
  });
}

async function handleMe(request, env) {
  const session = await currentSession(request, env);
  if (!session) {
    return json({
      account: null,
      signedIn: false,
      plan: "free",
      payments: paymentsConfigured(env),
      google: googleConfigured(env),
    });
  }
  const plan = await planFor(env, session.account_id);
  return json({
    account: {
      id: session.account_id,
      email: session.email,
      name: session.name || null,
      plan,
      limits: TIER_LIMITS[tierOf(plan)] || TIER_LIMITS.free,
      google: googleConfigured(env),
      payments: paymentsConfigured(env),
    },
  });
}

async function handleLogout(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const token = cookieValue(request, SESSION_COOKIE);
  if (token && env.DB) {
    try {
      await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    } catch {
      /* an unreadable session still signs the visitor out of this browser */
    }
  }
  return json({ ok: true }, 200, {});
}

/* ------------------------------------------------------------------ setups */

const SETUP_MAX = 12;

function cleanSetup(body) {
  const rate = Number(body?.rate);
  const semitones = Number(body?.semitones);
  const treble = body?.treble === true || body?.treble === 1;
  const name = String(body?.name || "").trim().slice(0, 60);
  if (!Number.isFinite(rate) || rate < 1 || rate > 2) return null;
  if (!Number.isFinite(semitones) || semitones < -12 || semitones > 12) return null;
  if (name.length < 1) return null;
  return { name, rate, semitones, treble };
}

async function requireAccount(request, env) {
  const session = await currentSession(request, env);
  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  const plan = await planFor(env, session.account_id);
  return { session, plan };
}

async function handleSetups(request, env, path) {
  if (!env.DB) return json({ error: "db_unavailable" }, 503);
  const auth = await requireAccount(request, env);
  if (auth.error) return auth.error;
  const { session, plan } = auth;
  const limit = TIER_LIMITS[tierOf(plan)]?.setups ?? 0;

  if (path === "/api/setups") {
    if (request.method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT id, name, rate, semitones, treble, created_at FROM nightcore_setups WHERE account_id = ? ORDER BY created_at DESC LIMIT 200",
      )
        .bind(session.account_id)
        .all();
      return json({
        setups: (rows.results || []).map((row) => ({
          id: row.id,
          name: row.name,
          rate: row.rate,
          semitones: row.semitones,
          treble: Boolean(row.treble),
          createdAt: row.created_at,
        })),
        limit,
        plan,
      });
    }
    if (request.method === "PUT" || request.method === "POST") {
      if (limit === 0) return json({ error: "upgrade_required" }, 403);
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid_json" }, 400);
      }
      const setup = cleanSetup(body);
      if (!setup) return json({ error: "invalid_setup" }, 400);
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM nightcore_setups WHERE account_id = ?")
        .bind(session.account_id)
        .first();
      if (Number(count?.n || 0) >= limit) return json({ error: "setup_limit_reached", limit }, 403);
      const id = "setup_" + randomHex(8);
      const now = new Date().toISOString();
      await env.DB.prepare(
        "INSERT INTO nightcore_setups (id, account_id, name, rate, semitones, treble, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(id, session.account_id, setup.name, setup.rate, setup.semitones, setup.treble ? 1 : 0, now)
        .run();
      return json({ setup: { id, ...setup, createdAt: now } }, 201);
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  const id = decodeURIComponent(path.slice("/api/setups/".length));
  if (!id) return json({ error: "not_found" }, 404);
  if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405);
  if (limit === 0) return json({ error: "upgrade_required" }, 403);
  const result = await env.DB.prepare("DELETE FROM nightcore_setups WHERE id = ? AND account_id = ?")
    .bind(id, session.account_id)
    .run();
  if (!result.meta || result.meta.changes === 0) return json({ error: "not_found" }, 404);
  return json({ deleted: true, id });
}

/* ---------------------------------------------------------------- payments */

function tierForPlan(plan) {
  return {
    free: { tier: "free", amount: 0 },
    plus: { tier: "plus", amount: 6.99, interval: "month" },
    "plus-annual": { tier: "plus", amount: 69, interval: "year" },
    studio: { tier: "studio", amount: 12.99, interval: "month" },
    "studio-annual": { tier: "studio", amount: 129, interval: "year" },
  }[plan] || null;
}

async function stripeCreate(env, plan, session, request) {
  const target = tierForPlan(plan);
  if (!target) return null;
  const amount = Math.round(target.amount * 100);
  const params = new URLSearchParams();
  params.set("mode", "subscription");
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", "usd");
  params.set("line_items[0][price_data][unit_amount]", String(amount));
  params.set("line_items[0][price_data][recurring][interval]", target.interval);
  params.set(
    "line_items[0][price_data][product_data][name]",
    `Nightcore Maker ${target.tier === "studio" ? "Studio" : "Plus"}`,
  );
  params.set(
    "success_url",
    `${siteOrigin(request)}/api/pay/return?session_id={CHECKOUT_SESSION_ID}&plan=${encodeURIComponent(plan)}&state=success`,
  );
  params.set("cancel_url", `${siteOrigin(request)}/pricing/`);
  params.set("client_reference_id", session.account_id);
  params.set("metadata[tier_id]", plan);
  params.set("subscription_data[metadata][tier_id]", plan);
  params.set("metadata[shipsite_project_id]", env.SHIPSITE_PROJECT_ID || "");
  if (session.email) params.set("customer_email", session.email);
  params.set("allow_promotion_codes", "true");

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.PAYMENT_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: params,
  });
  if (!response.ok) {
    console.error("stripe checkout failed", response.status, await response.text());
    return null;
  }
  const data = await response.json();
  return data?.url || null;
}

async function handleCheckout(request, env) {
  const url = new URL(request.url);
  const plan = String(url.searchParams.get("plan") || "");
  if (!planById(plan) || plan === "free") return redirect("/pricing/?state=unknown_plan");
  if (!paymentsConfigured(env)) return redirect("/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable");
  const session = await currentSession(request, env);
  if (!session) return redirect("/login/?next=checkout&plan=" + encodeURIComponent(plan));
  if (String(env.PAYMENT_PROVIDER || "").toLowerCase() === "waffo") {
    const result = await waffoCheckout(env, plan, {
      email: session.email,
      accountId: session.account_id,
      origin: siteOrigin(request),
    });
    if (!result.url) {
      console.error("waffo checkout unavailable", result.error, result.detail || "");
      return redirect("/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable");
    }
    return redirect(result.url, 303);
  }
  if (env.PAYMENT_PROVIDER !== "stripe") return redirect("/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable");
  const checkoutUrl = await stripeCreate(env, plan, session, request);
  if (!checkoutUrl) return redirect("/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable");
  return redirect(checkoutUrl, 303);
}

async function handleReturn(request, env) {
  const url = new URL(request.url);
  /* The confirmation travels with the visitor: the checkout page reads the
     provider's session id and reports the one completed purchase from it. */
  const passed = new URLSearchParams({ state: url.searchParams.get("state") || "returned" });
  const session = url.searchParams.get("session_id");
  const plan = url.searchParams.get("plan");
  if (session) passed.set("session_id", session);
  if (plan) passed.set("plan", plan);
  return redirect("/account/?" + passed.toString());
}

async function handlePortal(request, env) {
  if (paymentsConfigured(env) && env.PAYMENT_PORTAL_URL) {
    return redirect(env.PAYMENT_PORTAL_URL, 303);
  }
  if (wantsHtml(request)) {
    return humanPage(
      "Plan changes are not open yet",
      "No payment platform is connected to this site yet, so no plan renews and nothing is charged today. When payments are switched on, this is where a plan is changed or its renewal ended. A question about a charge goes to the contact page.",
      [
        ["Back to your account", "/account/"],
        ["See the plans", "/pricing/"],
        ["Contact", "/contact/"],
      ],
      200,
    );
  }
  return json({ error: "payments_not_connected" }, 503);
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

async function hmacHex(secret, payload) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * What a verified Waffo event says about one account's plan: a paid event puts
 * the tier on the account the checkout carried, a cancel or a refund takes it
 * off again. The tier comes from the product id the event names.
 */
async function storeWaffoEvent(env, event) {
  const data = (event && event.data) || {};
  const object = data.object || data.subscription || data || {};
  const metadata = Object.assign({}, data.metadata || {}, object.metadata || {});
  const accountId = String(
    metadata.account_id || object.accountId || data.accountId || "",
  );
  const productId = String(
    object.productId ||
      object.product_id ||
      (object.product && object.product.id) ||
      data.productId ||
      "",
  );
  const tierId = tierForProductId(env, productId) || String(metadata.tier_id || "");
  const plan = planById(tierId);
  const type = String(event.eventType || event.type || "").toLowerCase();
  const now = new Date().toISOString();
  if (!accountId || !plan) return { stored: false };

  if (/completed|succeeded|paid|activated|active|renewed/.test(type)) {
    const end =
      object.currentPeriodEnd || object.current_period_end || data.currentPeriodEnd || null;
    const periodEnd = end
      ? new Date(Number(end) > 1e12 ? Number(end) : Number(end) * 1000).toISOString()
      : null;
    await env.DB.prepare(
      "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, 'waffo', ?, 'active', ?, ?, ?)",
    )
      .bind(
        "sub_" + randomHex(8),
        accountId,
        plan.id,
        String(object.id || object.subscriptionId || ""),
        periodEnd,
        now,
        now,
      )
      .run();
    return { stored: true };
  }

  if (/cancel|refund|expire|failed|past_due/.test(type)) {
    await env.DB.prepare(
      "UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE account_id = ? AND status = 'active'",
    )
      .bind(now, accountId)
      .run();
    return { stored: true };
  }

  return { stored: false };
}

async function handleWebhook(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB) return json({ error: "db_unavailable" }, 503);
  if (!paymentsConfigured(env)) return json({ error: "payments_not_connected" }, 503);
  const raw = await request.text();

  if (String(env.PAYMENT_PROVIDER || "").toLowerCase() === "waffo") {
    /* Waffo signs every event with its own key: an event whose signature does
       not verify is refused before anything is written. */
    const event = verifyWaffoEvent(raw, request.headers.get("x-waffo-signature") || "");
    if (!event) return json({ error: "invalid_signature" }, 400);
    try {
      const stored = await storeWaffoEvent(env, event);
      return json({ received: true, stored: stored.stored });
    } catch (error) {
      console.error("waffo webhook store failed", error);
      return json({ error: "store_failed" }, 500);
    }
  }

  const signatureHeader = request.headers.get("stripe-signature") || "";
  const secret = env.PAYMENT_WEBHOOK_SECRET;
  if (env.PAYMENT_PROVIDER === "stripe" && secret) {
    let timestamp = "";
    let provided = "";
    for (const part of signatureHeader.split(",")) {
      const [key, value] = part.split("=");
      if (key === "t") timestamp = value;
      if (key === "v1") provided = value;
    }
    if (!timestamp || !provided) return json({ error: "invalid_signature" }, 400);
    const expected = await hmacHex(secret, `${timestamp}.${raw}`);
    if (!timingSafeEqual(expected, provided)) return json({ error: "invalid_signature" }, 400);
  }

  let event = {};
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const object = event?.data?.object || {};
  const type = String(event?.type || "");
  const now = new Date().toISOString();
  const tierId = String(object?.metadata?.tier_id || object?.subscription_details?.metadata?.tier_id || "");

  try {
    if (type === "checkout.session.completed" || type === "invoice.paid") {
      const accountId = String(object?.client_reference_id || object?.metadata?.account_id || "");
      const plan = planById(tierId);
      if (accountId && plan) {
        const periodEnd = object?.current_period_end
          ? new Date(Number(object.current_period_end) * 1000).toISOString()
          : null;
        const id = "sub_" + randomHex(8);
        await env.DB.prepare(
          "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)",
        )
          .bind(id, accountId, plan.id, env.PAYMENT_PROVIDER, String(object?.id || ""), periodEnd, now, now)
          .run();
      }
    } else if (type === "customer.subscription.deleted" || type === "charge.refunded") {
      const ref = String(object?.subscription || object?.id || "");
      const accountId = String(object?.metadata?.account_id || object?.client_reference_id || "");
      if (accountId) {
        await env.DB.prepare(
          "UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE account_id = ? AND status = 'active'",
        )
          .bind(now, accountId)
          .run();
      } else if (ref) {
        await env.DB.prepare(
          "UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE provider_ref = ? AND status = 'active'",
        )
          .bind(now, ref)
          .run();
      }
    }
  } catch (error) {
    console.error("webhook store failed", error);
    return json({ error: "store_failed" }, 500);
  }

  return json({ received: true });
}

/* ------------------------------------------------------------------ router */

export async function handleApi(request, env) {
  const url = new URL(request.url);
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);

  try {
    if (path === "/api/_site/events") return await handleEvents(request, env);
    if (path === "/api/_site/contact") return await handleContact(request, env);
    if (path === "/api/auth/config") {
      return json({ sign_in_ready: googleConfigured(env) });
    }
    if (path === "/api/auth/status") {
      return json({ google: googleConfigured(env), payments: paymentsConfigured(env) });
    }
    if (path === "/api/auth/google/start") return await handleGoogleStart(request, env);
    if (path === "/api/auth/google/callback") return await handleGoogleCallback(request, env);
    if (path === "/api/auth/me") return await handleMe(request, env);
    if (path === "/api/auth/logout") return await handleLogout(request, env);
    if (path === "/api/setups" || path.startsWith("/api/setups/")) {
      return await handleSetups(request, env, path);
    }
    if (path === "/api/pay/plan") {
      return json({
        plans: PLANS,
        free: PLANS[0],
        currency: "USD",
        payments_connected: paymentsConfigured(env),
      });
    }
    if (path === "/api/pay/checkout") return await handleCheckout(request, env);
    if (path === "/api/pay/return") return await handleReturn(request, env);
    if (path === "/api/pay/portal") return await handlePortal(request, env);
    if (path === "/api/pay/webhook") return await handleWebhook(request, env);
  } catch (error) {
    console.error("api failure", path, error);
    return json({ error: "server_error" }, 500);
  }

  return null;
}

export { PLANS, SETUP_MAX };
