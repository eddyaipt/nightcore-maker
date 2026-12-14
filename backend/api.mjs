/**
 * The site's API. worker.mjs imports `handleApi` and calls it before the asset
 * layer, so every /api/... route is answered here.
 *
 * Nothing in this module accepts audio: a nightcore is rendered in the
 * visitor's browser, and a saved setup is a name and three numbers. The only
 * things stored are the setups, the sessions behind Google sign-in, the plan a
 * payment granted, and the messages the contact form sends.
 */

import {
  createCheckoutSession,
  querySubscriptionOrders,
  verifyWaffoWebhook,
  waffoCredentials,
} from "./waffo.mjs";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

const SESSION_COOKIE = "nc_session";
const OAUTH_STATE_COOKIE = "nc_oauth_state";
const OAUTH_RETURN_COOKIE = "nc_oauth_return";
const HINT_COOKIE = "shipsite_session_hint";
/* One free full download for an anonymous visitor, before any sign-in wall.
   The token cookie names the visitor's grant; its consumed state lives in D1
   (and the cookie survives as the fallback marker when D1 is unreachable). */
const FREE_DOWNLOAD_COOKIE = "nc_free_dl";
const FREE_DOWNLOAD_DAYS = 365;
const SESSION_DAYS = 30;

/** Every plan the pricing page sells, with what each one gives. */
const PLANS = [
  {
    id: "free",
    name: "Free",
    amount_usd: 0,
    period: "month",
    entitlements: [
      "Preview and play whole songs free in your browser, no account needed",
      "3 songs a month to download — sign in with Google to download",
      "1 song in one batch",
      "Whole-song WAV and 320 kbps MP3 download, no watermark",
      "No saved setups, no treble lift",
    ],
  },
  {
    id: "plus",
    name: "Plus",
    amount_usd: 2.99,
    period: "month",
    entitlements: [
      "60 nightcores a month, up from 3 on the free tier",
      "Songs up to 20 minutes long, up from 15",
      "20 saved speed-and-pitch setups",
      "Light treble lift at export",
      "WAV and 320 kbps MP3, no watermark",
    ],
  },
  {
    id: "studio",
    name: "Studio",
    amount_usd: 4.99,
    period: "month",
    entitlements: [
      "200 nightcores a month, up from 60 on Plus",
      "Songs up to 30 minutes long, up from 20",
      "20 songs in one batch",
      "100 saved speed-and-pitch setups",
      "Light treble lift at export",
      "WAV and 320 kbps MP3, no watermark",
    ],
  },
  /* Annual tiers stay off the shelf: the owner took the yearly plans
     (Plus $69, Studio $129) down on 2026-12-06 and will reopen them later.
     PLAN_BY_PRODUCT below still resolves their products, so a subscription
     bought before then keeps what it paid for. */
];

/* The pricing contract's own numbers, per tier — the same ones the pricing
   page's comparison table shows (songs per month 3/60/200, songs per batch
   1/1/20, longest file 15/20/30 minutes, saved setups 0/20/100). */
const TIER_LIMITS = {
  free: { songsPerMonth: 3, batch: 1, maxFileMinutes: 15, setups: 0, effects: 0, treble: false },
  plus: { songsPerMonth: 60, batch: 1, maxFileMinutes: 20, setups: 20, effects: 1, treble: true },
  studio: { songsPerMonth: 200, batch: 20, maxFileMinutes: 30, setups: 100, effects: 1, treble: true },
};

function tierOf(planId) {
  const id = String(planId || "free");
  if (id.startsWith("plus")) return "plus";
  if (id.startsWith("studio")) return "studio";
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

/** A readable cookie that tells the page a session may exist, so the header fetches /api/auth/me. */
function hintCookie(maxAge) {
  return `${HINT_COOKIE}=1; Path=/; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

/** Only a local path: one leading slash, no scheme, no protocol-relative //, else the home page. */
function sanitizeReturnTo(raw) {
  const value = String(raw || "");
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("://")) return "/";
  return value;
}

/** A redirect that can carry several Set-Cookie headers (a plain object cannot). */
function redirectWithCookies(location, status, cookies) {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status, headers });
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

/** Events only the Worker itself may write: a browser cannot claim a sale. */
const SERVER_EVENTS = new Set(["purchase", "refund", "first_paid_use"]);

async function recordServerEvent(env, name, path, props, sid = "") {
  if (!env.DB) return;
  /* id "evs_" + 16 hex marks a fact the site's server saw, never a page. */
  const id = "evs_" + randomHex(8);
  const now = new Date().toISOString();
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, name, path, JSON.stringify(props), now, String(sid || "").slice(0, 40))
      .run();
  } catch {
    try {
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(id, name, path, JSON.stringify(props), now)
        .run();
    } catch (error) {
      console.error("server event insert failed", name, error);
    }
  }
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
  if (SERVER_EVENTS.has(name)) return json({ error: "server_event" }, 400);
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

  // The tab's own random visit id: it joins this event to the rest of the same
  // visit (a page view, a download, a checkout) and names no one.
  const sid = String(body?.sid || "").slice(0, 40);
  const id = "evt_" + randomHex(8);
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, name, path, JSON.stringify(props), now, sid)
      .run();
  } catch (error) {
    // A database migrated before the visit id must still keep the event.
    try {
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(id, name, path, JSON.stringify(props), now)
        .run();
    } catch (fallbackError) {
      console.error("event insert failed", fallbackError ?? error);
    }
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
  /* Waffo, the owner's payment platform: a merchant pair is bound. */
  return Boolean(waffoCredentials(env));
}

/**
 * The site's own recorded orders: every Waffo charge the webhook or the
 * reconciliation path wrote, newest first. No buyer email leaves here — only
 * what a revenue reader needs. Each row carries siteRecorded: true by being
 * present; a provider charge that matches no row means a lost webhook.
 */
async function siteRecords(env) {
  if (!env.DB) return [];
  try {
    const { results } = await env.DB.prepare(
      "SELECT order_ref, tier_id, amount_usd, status, created_at FROM waffo_payment_events WHERE status = 'paid' ORDER BY created_at DESC LIMIT 100",
    ).all();
    return (results || []).map((row) => ({
      orderRef: row.order_ref,
      tier: row.tier_id,
      amountUsd: row.amount_usd,
      paidAt: row.created_at,
      siteRecorded: true,
    }));
  } catch {
    /* table not migrated yet */
    return [];
  }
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

/* Owner, 2026-12-07: a pending reconciliation row means a webhook wrote a
   purchase but the entitlement did not verify afterwards. Every entitlement
   read for that account retries the write first, so a paid visitor is never
   left on the free plan while a retry is still possible. */
async function retryReconciliations(env, accountId) {
  if (!env.DB || !accountId) return;
  try {
    const pending = await env.DB.prepare(
      "SELECT id, tier_id, provider_ref FROM payment_reconciliations WHERE account_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 5",
    )
      .bind(accountId)
      .all();
    for (const row of pending.results ?? []) {
      const tier = String(row.tier_id || "");
      if (!planById(tier) || tier === "free") continue;
      const existing = await env.DB.prepare(
        "SELECT id FROM subscriptions WHERE account_id = ? AND status = 'active'",
      )
        .bind(accountId)
        .first();
      const now = new Date().toISOString();
      if (existing) {
        await env.DB.prepare(
          "UPDATE subscriptions SET tier_id = ?, provider_ref = COALESCE(?, provider_ref), updated_at = ? WHERE id = ?",
        )
          .bind(tier, row.provider_ref || null, now, existing.id)
          .run();
      } else {
        await env.DB.prepare(
          "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, 'waffo', ?, 'active', NULL, ?, ?)",
        )
          .bind(randomHex(16), accountId, tier, row.provider_ref || "", now, now)
          .run();
      }
      const checked = await planFor(env, accountId);
      if (checked === tier) {
        await env.DB.prepare(
          "UPDATE payment_reconciliations SET status = 'resolved', updated_at = ? WHERE id = ?",
        )
          .bind(now, row.id)
          .run();
      } else {
        console.error("entitlement_retry_failed", { accountId, expected: tier, read: checked });
      }
    }
  } catch {
    /* a failed retry leaves the row pending for the next read */
  }
}

/* Owner, 2026-12-07 (order ORD_5EVhxeMfZUjSgnLm8NKCNL): backfill. A paid
   Waffo order whose delivery could not be matched to its account at webhook
   time is granted here instead, from the stored waffo_payment_events row,
   once we know the account (session fetch, sign-in return). */
async function reconcilePaidEvents(env, accountId, email) {
  if (!env.DB || !accountId) return;
  try {
    const now = new Date().toISOString();
    const rows = await env.DB.prepare(
      `SELECT id, order_ref, tier_id FROM waffo_payment_events
         WHERE status = 'paid' AND (account_id = ?1 OR (buyer_email IS NOT NULL AND lower(buyer_email) = ?2))
         ORDER BY created_at DESC LIMIT 5`,
    )
      .bind(accountId, String(email || "").toLowerCase())
      .all();
    for (const row of rows.results ?? []) {
      const tier = String(row.tier_id || "");
      if (!planById(tier) || tier === "free") continue;
      const active = await planFor(env, accountId);
      if (active !== tier) {
        const existing = await env.DB.prepare(
          "SELECT id FROM subscriptions WHERE account_id = ? AND status = 'active'",
        )
          .bind(accountId)
          .first();
        if (existing) {
          await env.DB.prepare(
            "UPDATE subscriptions SET tier_id = ?, provider = 'waffo', provider_ref = ?, updated_at = ? WHERE id = ?",
          )
            .bind(tier, row.order_ref, now, existing.id)
            .run();
        } else {
          await env.DB.prepare(
            "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, 'waffo', ?, 'active', NULL, ?, ?)",
          )
            .bind("sub_" + randomHex(8), accountId, tier, row.order_ref, now, now)
            .run();
        }
      }
      await env.DB.prepare(
        "UPDATE waffo_payment_events SET account_id = ?, updated_at = ? WHERE id = ? AND (account_id IS NULL OR account_id <> ?)",
      )
        .bind(accountId, now, row.id, accountId)
        .run()
        .catch(() => undefined);
    }
  } catch {
    /* leave the stored event for the next read */
  }
}

async function handleGoogleStart(request, env) {
  if (!googleConfigured(env)) {
    /* Not ready: a script gets a machine answer that agrees with
       /api/auth/config, and a visitor is sent to a page of the site that
       says the same thing rather than a raw error. */
    if (wantsHtml(request)) return redirect(`${siteOrigin(request)}/?state=signin_unavailable`, 302);
    return json({ error: "google_auth_not_configured" }, 409);
  }
  const wanted = sanitizeReturnTo(new URL(request.url).searchParams.get("returnTo"));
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
  const backCookie = [
    `${OAUTH_RETURN_COOKIE}=${encodeURIComponent(wanted)}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Max-Age=600",
  ].join("; ");
  return redirectWithCookies(authorize.toString(), 302, [cookie, backCookie]);
}

async function handleGoogleCallback(request, env) {
  if (!googleConfigured(env)) return redirect("/?state=signin_unavailable");
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== cookieValue(request, OAUTH_STATE_COOKIE)) {
    return redirect("/?state=signin_failed");
  }
  if (!env.DB) return redirect("/?state=signin_failed");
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
    if (!tokenResponse.ok) return redirect("/?state=signin_failed");
    const tokens = await tokenResponse.json();
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    if (!profileResponse.ok) return redirect("/?state=signin_failed");
    profile = await profileResponse.json();
  } catch {
    return redirect("/?state=signin_failed");
  }

  const email = String(profile?.email || "").toLowerCase();
  if (!email) return redirect("/?state=signin_failed");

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

  /* A guest who bought first and signed in after keeps the plan. */
  try {
    const previous = await currentSession(request, env);
    if (previous && previous.account_id && previous.account_id !== account.id) {
      await env.DB.prepare("UPDATE subscriptions SET account_id = ? WHERE account_id = ?")
        .bind(account.id, previous.account_id)
        .run();
    }
  } catch {
    /* nothing was bought on that account */
  }

  /* Heal a paid order whose webhook had no account: the buyer just signed in. */
  try {
    await reconcilePaidEvents(env, account.id, email);
  } catch {
    /* reconciliation is best-effort on sign-in */
  }

  const token = randomHex(24);
  await env.DB.prepare(
    "INSERT INTO sessions (token, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(token, account.id, now, isoIn(SESSION_DAYS * 86400_000))
    .run();

  return redirectWithCookies(sanitizeReturnTo(cookieValue(request, OAUTH_RETURN_COOKIE)), 303, [
    sessionCookie(token, SESSION_DAYS * 86400),
    hintCookie(SESSION_DAYS * 86400),
    `${OAUTH_STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    `${OAUTH_RETURN_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
  ]);
}

async function handleMe(request, env) {
  const session = await currentSession(request, env);
  if (!session) {
    const grant = await freeDownloadState(env, cookieValue(request, FREE_DOWNLOAD_COOKIE));
    return json({
      account: null,
      signedIn: false,
      plan: "free",
      payments: paymentsConfigured(env),
      google: googleConfigured(env),
      freeFullDownload: { available: grant.available, consumed: grant.consumed },
    });
  }
  /* A session whose purchase failed its post-write check is healed here before the
     plan is read, so the header never shows Plan: Free after a paid webhook. */
  await retryReconciliations(env, session.account_id);
  /* Heal paid Waffo events recorded without an account as soon as the buyer
     reads their session, so the header shows the paid plan immediately. */
  try {
    await reconcilePaidEvents(env, session.account_id, session.email);
  } catch {
    /* reconciliation is best-effort on session read */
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
      /* Post-payment use is counted (conversion check step 5): the first run
         of the paid lane records first_paid_use once per account, and every
         further paid-lane run records paid_use, so "did the buyer actually
         use what they paid for" is measurable per account and plan. */
      if (plan !== "free") {
        try {
          const seen = await env.DB.prepare(
            "SELECT COUNT(*) AS n FROM shipsite_events WHERE name = ? AND sid = ?",
          )
            .bind("first_paid_use", session.account_id)
            .first();
          if (!Number(seen?.n || 0)) {
            await recordServerEvent(env, "first_paid_use", "/api/setups", { plan }, session.account_id);
          } else {
            await recordServerEvent(env, "paid_use", "/api/setups", { plan }, session.account_id);
          }
        } catch (error) {
          console.error("paid use event failed", error);
        }
      }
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

/* ------------------------------------------------ monthly download usage */

/* Per-account monthly download usage: the free plan's 3 songs/month and the
   paid quotas are enforced here, per account, per calendar month (UTC).
   Previews are free and never counted; only downloads consume a song. */
function usageMonth() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function handleUsage(request, env) {
  if (!env.DB) return json({ error: "db_unavailable" }, 503);
  const auth = await requireAccount(request, env);
  if (auth.error) return auth.error;
  const { session, plan } = auth;
  const month = usageMonth();
  const limit = TIER_LIMITS[tierOf(plan)]?.songsPerMonth ?? 0;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS monthly_usage (account_id TEXT NOT NULL, month TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, PRIMARY KEY (account_id, month))",
  ).run();
  if (request.method === "GET") {
    const row = await env.DB.prepare(
      "SELECT count FROM monthly_usage WHERE account_id = ? AND month = ?",
    )
      .bind(session.account_id, month)
      .first();
    const count = Number(row?.count || 0);
    return json({ month, count, limit, remaining: Math.max(0, limit - count), plan });
  }
  if (request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    if (body?.action !== "consume") return json({ error: "invalid_action" }, 400);
    await env.DB.prepare(
      "INSERT INTO monthly_usage (account_id, month, count, updated_at) VALUES (?, ?, 0, ?) ON CONFLICT (account_id, month) DO NOTHING",
    )
      .bind(session.account_id, month, new Date().toISOString())
      .run();
    /* Atomic consume: the row only moves when count < limit, so two tabs
       cannot both spend the last song of the month. */
    const bump = await env.DB.prepare(
      "UPDATE monthly_usage SET count = count + 1, updated_at = ? WHERE account_id = ? AND month = ? AND count < ? RETURNING count",
    )
      .bind(new Date().toISOString(), session.account_id, month, limit)
      .run();
    const nextCount = bump.meta?.changes ? Number(bump.results?.[0]?.count) : null;
    if (nextCount === null || !Number.isFinite(nextCount)) {
      const row = await env.DB.prepare(
        "SELECT count FROM monthly_usage WHERE account_id = ? AND month = ?",
      )
        .bind(session.account_id, month)
        .first();
      return json({ error: "monthly_limit_reached", count: Number(row?.count || 0), limit }, 403);
    }
    return json({ month, count: nextCount, limit, remaining: Math.max(0, limit - nextCount) });
  }
  return json({ error: "method_not_allowed" }, 405);
}

/* --------------------------------------------- anonymous free download grant */

function freeDownloadCookie(token, maxAge) {
  return [
    `${FREE_DOWNLOAD_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ].join("; ");
}

/** Deterministic capability state the UI reads: has this visitor's one free
    full download been used? A visitor with no token yet has it available. */
async function freeDownloadState(env, token) {
  if (!token) return { available: true, consumed: false };
  if (!env.DB) return { available: true, consumed: false };
  try {
    const row = await env.DB.prepare(
      "SELECT token FROM anonymous_downloads WHERE token = ?",
    )
      .bind(token)
      .first();
    return row
      ? { available: false, consumed: true }
      : { available: true, consumed: false };
  } catch {
    /* table not migrated yet: the grant is still available */
    return { available: true, consumed: false };
  }
}

/** GET answers the capability state; POST spends the one free full download
    and flips it consumed. Signed-in downloads never touch this: their quota
    is the per-account monthly_usage one, unchanged. */
async function handleDownloadGrant(request, env) {
  let token = cookieValue(request, FREE_DOWNLOAD_COOKIE);
  const fresh = !token;
  if (fresh) token = randomHex(16);

  if (request.method === "GET") {
    const state = await freeDownloadState(env, token);
    const headers = new Headers(JSON_HEADERS);
    if (fresh) headers.append("set-cookie", freeDownloadCookie(token, FREE_DOWNLOAD_DAYS * 86400));
    return new Response(
      JSON.stringify({
        freeFullDownloadAvailable: state.available,
        freeFullDownloadConsumed: state.consumed,
      }),
      { status: 200, headers },
    );
  }

  if (request.method === "POST") {
    let recorded = false;
    if (env.DB) {
      try {
        await env.DB.prepare(
          "CREATE TABLE IF NOT EXISTS anonymous_downloads (token TEXT PRIMARY KEY, month TEXT NOT NULL, consumed_at TEXT NOT NULL)",
        ).run();
        /* Atomic consume: the row only appears for an unconsumed token, so a
           second attempt from the same visitor cannot spend the grant twice. */
        const insert = await env.DB.prepare(
          "INSERT INTO anonymous_downloads (token, month, consumed_at) VALUES (?, ?, ?) ON CONFLICT (token) DO NOTHING",
        )
          .bind(token, usageMonth(), new Date().toISOString())
          .run();
        recorded = Boolean(insert.meta?.changes);
      } catch {
        /* no store: the cookie below still marks this browser's grant */
      }
    }
    const headers = new Headers(JSON_HEADERS);
    headers.append("set-cookie", freeDownloadCookie(token, FREE_DOWNLOAD_DAYS * 86400));
    if (!recorded) {
      const state = await freeDownloadState(env, token);
      if (state.consumed) {
        return new Response(
          JSON.stringify({
            error: "free_download_used",
            freeFullDownloadAvailable: false,
            freeFullDownloadConsumed: true,
          }),
          { status: 403, headers },
        );
      }
    }
    return new Response(
      JSON.stringify({
        granted: true,
        freeFullDownloadAvailable: false,
        freeFullDownloadConsumed: true,
      }),
      { status: 200, headers },
    );
  }

  return json({ error: "method_not_allowed" }, 405);
}

/* ---------------------------------------------------------------- payments */

/* What is on sale: Plus $2.99/mo and Studio $4.99/mo, monthly only (owner
   decision 2026-12-06). The $6.99/$69/$12.99/$129 products are archived in
   the owner's Waffo store; PLAN_BY_PRODUCT still resolves them so an earlier
   subscriber keeps what they paid for. */
/* Product ids are environment-specific in the owner's Waffo store: these are
   the test-environment ids (preview runs test payments). Production keys are
   not added yet ($SHIPSITE_SECRET_PAYMENT_MERCHANT_ID / _PRIVATE_KEY are
   owner-pending); when they land, set the production ids for the same two
   products there. */
const PRODUCT_BY_PLAN = {
  plus: "PROD_6zPoXEUFXLEmP92JNTeP65",
  studio: "PROD_3PY7arq3qZqe2OJJ0GGidL",
};

const PLAN_BY_PRODUCT = {
  PROD_6zPoXEUFXLEmP92JNTeP65: "plus",
  PROD_6S6XEnR2lyPBVdoL7xFVgz: "plus-annual",
  PROD_3PY7arq3qZqe2OJJ0GGidL: "studio",
  PROD_4pioeyaCk6tiC2rI4aiI7n: "studio-annual",
};

/* Keys and price ids go by environment, never by which secret happens to
   exist: production reads PAYMENT_CATALOG (its live Waffo product ids,
   {"plus":"PROD_…","studio":"PROD_…"}); without it (the preview) the test
   ids above apply. */
function catalogFor(env) {
  if (env.PAYMENT_CATALOG) {
    try {
      const parsed = JSON.parse(env.PAYMENT_CATALOG);
      if (parsed && parsed.plus && parsed.studio) return parsed;
    } catch {
      /* fall through to the test ids */
    }
  }
  return PRODUCT_BY_PLAN;
}

function productByPlan(env, plan) {
  return catalogFor(env)[plan] || "";
}

function planByProduct(env, productId) {
  const catalog = catalogFor(env);
  for (const plan of Object.keys(catalog)) {
    if (catalog[plan] === productId) return plan;
  }
  return PLAN_BY_PRODUCT[productId] || "";
}

/**
 * A buyer with no account yet: checkout makes one, so paying never waits on a
 * sign-in screen. It holds no email and no name, and a later Google sign-in in
 * the same browser carries its subscription over to that account.
 */
async function guestAccount(env) {
  if (!env.DB) return null;
  try {
    const now = new Date().toISOString();
    const accountId = "acc_" + randomHex(8);
    const email = "guest_" + randomHex(8) + "@guest.nightcoremaker.app";
    await env.DB.prepare("INSERT INTO accounts (id, email, name, created_at) VALUES (?, ?, ?, ?)")
      .bind(accountId, email, "", now)
      .run();
    const token = randomHex(24);
    await env.DB.prepare(
      "INSERT INTO sessions (token, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    )
      .bind(token, accountId, now, isoIn(SESSION_DAYS * 86400_000))
      .run();
    return { accountId, token, email };
  } catch (error) {
    console.error("guest account failed", error);
    return null;
  }
}

/* The funnel's visit id: the page sets it as a cookie when the visitor's
   session starts, so the checkout link needs no id of its own and the start
   event is still tied to the same visit. */
const VISIT_COOKIE = "ncr_visit";

function visitIdFrom(request, url) {
  const fromQuery = String(url.searchParams.get("sid") || "").slice(0, 40);
  if (fromQuery) return fromQuery;
  const header = request.headers.get("cookie") || "";
  const match = header.match(new RegExp("(?:^|;\\s*)" + VISIT_COOKIE + "=([a-z0-9]{6,40})"));
  return match ? match[1] : "";
}

async function handleCheckout(request, env) {
  const url = new URL(request.url);
  const plan = String(url.searchParams.get("plan") || "");
  const sid = visitIdFrom(request, url);
  if (!planById(plan) || plan === "free") return redirect("/pricing/?state=unknown_plan");
  if (!productByPlan(env, plan)) return redirect("/pricing/?state=not_open");
  if (!paymentsConfigured(env)) return redirect("/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable");
  let session = await currentSession(request, env);
  let guest = null;
  if (!session) {
    /* A signed-out buyer goes straight to checkout on a guest account: paying
       never waits on a sign-in screen. The purchase belongs to the guest
       account; the existing reconcilePaidEvents on a later Google sign-in
       carries the subscription over to the account they then reach. */
    guest = await guestAccount(env);
    if (!guest) return redirect("/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable");
    await recordServerEvent(env, "checkout_gate", "/api/pay/checkout", { mode: "guest", plan }, sid);
  }
  const accountId = session ? String(session.account_id || session.accountId || "") : String(guest.accountId || "");
  if (!accountId) return redirect("/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable");
  /* A buyer already on this tier (or a higher one) does not buy it twice:
     the account's active subscription answers, and the portal is where they
     see the plan they hold and can manage or cancel it. */
  const TIER_RANK = { free: 0, plus: 1, studio: 2 };
  let heldTier = "";
  try {
    const held = await env.DB.prepare(
      "SELECT tier_id FROM subscriptions WHERE account_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1",
    ).bind(accountId).first();
    heldTier = String(held?.tier_id || "");
  } catch (error) {
    console.error("subscription lookup failed", error);
  }
  if (heldTier && (TIER_RANK[heldTier] ?? 0) >= (TIER_RANK[plan] ?? 1)) {
    return redirect("/api/pay/portal", 303);
  }
  const credentials = waffoCredentials(env);
  const origin = url.origin;
  const externalId = plan + "|" + accountId + "|" + randomHex(4);
  const projectId = String(env.SHIPSITE_PROJECT_ID || "");
  try {
    const created = await createCheckoutSession(credentials, {
      productId: productByPlan(env, plan),
      externalId,
      /* This site's own Waffo store, so the order attributes to it. */
      storeId: credentials.storeId,
      successUrl: origin + "/api/pay/return?plan=" + encodeURIComponent(plan) + "&state=success",
      cancelUrl: origin + "/checkout/?plan=" + encodeURIComponent(plan) + "&state=cancelled",
      buyerEmail: (session && session.email) || (guest ? guest.email : undefined),
    });
    if (!created || !created.checkoutUrl) throw new Error("no checkout url");
    await recordServerEvent(env, "checkout_started", "/api/pay/checkout", { plan, mode: credentials.environment, project: projectId || undefined }, sid);
    if (guest && guest.token) {
      /* The guest session rides on the redirect to Waffo, so the visitor who
         comes back to the site is signed in as the account that paid. */
      return redirectWithCookies(created.checkoutUrl, 303, [
        sessionCookie(guest.token, SESSION_DAYS * 86400),
        hintCookie(SESSION_DAYS * 86400),
      ]);
    }
    return redirect(created.checkoutUrl, 303);
  } catch (error) {
    console.error("checkout failed", error);
    return redirect(
      "/checkout/?plan=" + encodeURIComponent(plan) + "&state=unavailable",
      302,
    );
  }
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
  /* Owner (orq_r1jdsbhf7o / orq_rj5vb97ced): on a successful return, confirm the
     purchase against Waffo itself and write the entitlement here, so the buyer's
     plan is right even when the webhook is late or missing. The webhook stays
     idempotent, so a late delivery still lands. */
  if (url.searchParams.get("state") === "success" && (session || plan)) {
    const confirmed = await confirmPurchase(env, request, session || "").catch((error) => {
      console.error("return_confirm_failed", error);
      return { confirmed: "", plan: "" };
    });
    if (confirmed.confirmed) passed.set("confirmed", confirmed.confirmed);
    if (confirmed.confirmed && confirmed.plan && !plan) passed.set("plan", confirmed.plan);
    if (confirmed.confirmed === "none") passed.set("confirmed", "none");
  }
  return redirect("/checkout/?" + passed.toString());
}

/**
 * Called from the checkout return with state=success: look up the buyer's
 * completed order at Waffo and, if it is paid and not yet recorded, write the
 * payment event and the subscription the same way the webhook's paid branch
 * does. Answers { confirmed: "<plan>" } only when a paid provider order was
 * found and the entitlement read back as that plan; { confirmed: "none" } when
 * Waffo answers but shows no paid order yet. Never grants a plan without a
 * paid provider answer.
 */
async function confirmPurchase(env, request, sessionId) {
  if (!env.DB || !paymentsConfigured(env)) return { confirmed: "", plan: "" };
  const current = await currentSession(request, env);
  const accountId = String(current?.accountId || "");
  const email = String(current?.email || "").toLowerCase();
  if (!accountId && !email) return { confirmed: "", plan: "" };
  const credentials = waffoCredentials(env);
  if (!credentials) return { confirmed: "", plan: "" };

  let orders = [];
  try {
    orders = await querySubscriptionOrders(credentials, 50);
  } catch (error) {
    console.error("return_order_query_failed", error);
    return { confirmed: "", plan: "" };
  }

  const paidStatus = ["paid", "completed", "succeeded", "active", "success"];
  const cancelledStatus = ["refunded", "canceled", "cancelled", "expired", "failed", "refund"];
  for (const order of orders) {
    /* This site's own store only (owner rule P25). */
    const orderStoreId = String(order?.store?.id || order?.storeId || credentials.storeId || "");
    if (env.WAFFO_STORE_ID && orderStoreId !== String(env.WAFFO_STORE_ID)) continue;
    const status = String(order?.status || "").toLowerCase();
    if (cancelledStatus.includes(status)) continue;
    if (!paidStatus.includes(status) && !/paid|succeed|complete|active|renew|payment/.test(status)) continue;
    const externalId = String(order?.orderMerchantExternalId || order?.merchantExternalId || "");
    const parts = externalId.split("|");
    const buyerEmail = String(order?.buyerEmail || order?.buyer_email || "").toLowerCase();
    /* Match by the account id this checkout embedded in the external id, else by
       the signed-in buyer's email (Waffo binds the order to it at checkout). */
    const matches = (accountId && parts[1] === accountId) || (email && buyerEmail === email);
    if (!matches) continue;
    const productId = String(order?.subscriptionProduct?.id || order?.productId || "");
    const planFromExternal = String(parts[0] || "");
    const plan =
      planById(planFromExternal) && planFromExternal !== "free"
        ? planFromExternal
        : planByProduct(env, productId) || "";
    if (!plan) continue;
    const ref = String(order?.subscriptionId || order?.orderId || order?.id || sessionId || "");
    if (!ref) continue;
    const result = await applyPaidOrder(env, {
      accountId,
      email: buyerEmail || email,
      plan,
      ref,
      amount: Number(order?.amountUsd ?? order?.amount ?? 0) || 0,
      payload: JSON.stringify({ source: "return", order }).slice(0, 8000),
    });
    return { confirmed: result.plan || plan, plan: result.plan || plan };
  }
  /* Waffo answered but no paid order matches this buyer yet: the webhook may
     still be on its way. Say so, grant nothing. */
  return { confirmed: "none", plan: "" };
}

/**
 * The webhook's paid branch, extracted so the return path writes the exact same
 * rows: the waffo_payment_events row (idempotent upsert by order_ref), the
 * subscriptions upsert, the entitlement read-back with one retry, and a
 * pending payment_reconciliations row when the read-back still fails. The
 * webhook keeps its own flow on top of this and remains idempotent.
 */
async function applyPaidOrder(env, { accountId, email, plan, ref, amount, payload }) {
  const now = new Date().toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO waffo_payment_events
         (id, order_ref, event_type, tier_id, account_id, buyer_email, amount_usd, payload, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(order_ref) DO UPDATE SET
         event_type = excluded.event_type,
         tier_id = COALESCE(excluded.tier_id, waffo_payment_events.tier_id),
         account_id = COALESCE(excluded.account_id, waffo_payment_events.account_id),
         buyer_email = COALESCE(excluded.buyer_email, waffo_payment_events.buyer_email),
         amount_usd = excluded.amount_usd,
         payload = excluded.payload,
         status = excluded.status,
         updated_at = excluded.updated_at`,
    )
      .bind("wpe_" + randomHex(8), ref, "paid", plan || null, accountId || null, email || null, amount, payload, "paid", now, now)
      .run();
  } catch (error) {
    console.error("return_event_store_failed", error);
  }

  if (accountId && plan) {
    const existing = await env.DB.prepare(
      "SELECT id FROM subscriptions WHERE account_id = ? AND status = 'active'",
    )
      .bind(accountId)
      .first();
    if (existing) {
      await env.DB.prepare(
        "UPDATE subscriptions SET tier_id = ?, provider_ref = ?, updated_at = ? WHERE id = ?",
      )
        .bind(plan, ref, now, existing.id)
        .run();
    } else {
      await env.DB.prepare(
        "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, 'waffo', ?, 'active', NULL, ?, ?)",
      )
        .bind("sub_" + randomHex(8), accountId, plan, ref, now, now)
        .run();
    }
    /* Owner, 2026-12-07: read the entitlement back and prove the plan really
       changed; retry once, then leave a pending reconciliation row. */
    let readBack = await planFor(env, accountId);
    if (readBack !== plan) {
      const existingRetry = await env.DB.prepare(
        "SELECT id FROM subscriptions WHERE account_id = ? AND status = 'active'",
      )
        .bind(accountId)
        .first();
      if (existingRetry) {
        await env.DB.prepare(
          "UPDATE subscriptions SET tier_id = ?, provider_ref = ?, updated_at = ? WHERE id = ?",
        )
          .bind(plan, ref, now, existingRetry.id)
          .run();
      } else {
        await env.DB.prepare(
          "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, 'waffo', ?, 'active', NULL, ?, ?)",
        )
          .bind("sub_" + randomHex(8), accountId, plan, ref, now, now)
          .run();
      }
      readBack = await planFor(env, accountId);
      if (readBack !== plan) {
        await env.DB.prepare(
          "INSERT INTO payment_reconciliations (id, account_id, tier_id, provider_ref, reason, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'entitlement_check_failed', 'pending', ?, ?)",
        )
          .bind("rec_" + randomHex(8), accountId, plan, ref, now, now)
          .run()
          .catch(() => undefined);
        return { plan: "", reconciled: true };
      }
    }
    const mode = waffoCredentials(env)?.environment === "prod" ? "live" : "test";
    await recordServerEvent(env, "checkout_completed", "/api/pay/return", { plan, mode, project: env.SHIPSITE_PROJECT_ID || undefined });
    await recordServerEvent(env, "purchase", "/api/pay/return", { plan, amount_usd: amount, mode, project: env.SHIPSITE_PROJECT_ID || undefined });
    return { plan };
  }
  return { plan: "" };
}

async function handlePortal(request, env) {
  if (paymentsConfigured(env) && env.PAYMENT_PORTAL_URL) {
    return redirect(env.PAYMENT_PORTAL_URL, 303);
  }
  /* A signed-out visitor signs in first, then comes straight back here. */
  let session = await currentSession(request, env);
  if (!session) {
    if (googleConfigured(env)) {
      return redirect("/api/auth/google/start?returnTo=" + encodeURIComponent("/api/pay/portal"), 303);
    }
    if (wantsHtml(request)) {
      return humanPage(
        "Sign in to manage your plan",
        "This page shows and ends a paid plan's renewal, so it needs your account. Sign in with Google from the account page first.",
        [["Make a nightcore", "/"], ["See the plans", "/pricing/"]],
        200,
      );
    }
    return json({ error: "signin_required" }, 401);
  }
  if (!env.DB) {
    if (wantsHtml(request)) {
      return humanPage(
        "Plan details are not available right now",
        "The account store is not connected, so no plan renews and nothing is charged today. A question about a charge goes to the contact page.",
        [["Make a nightcore", "/"], ["See the plans", "/pricing/"], ["Contact", "/contact/"]],
        200,
      );
    }
    return json({ error: "db_unavailable" }, 503);
  }
  const accountId = String(session.account_id || session.accountId || "");
  const plan = await planFor(env, accountId);
  if (!plan || tierOf(plan) === "free") {
    if (wantsHtml(request)) {
      return humanPage(
        "No paid plan to manage",
        "You are not on a paid plan, so there is no renewal to change. The Plus plan is $2.99 a month and the Studio plan is $4.99 a month if you want one.",
        [["See the plans", "/pricing/"], ["Make a nightcore", "/"], ["Account", "/account/"]],
        200,
      );
    }
    return json({ plan: "free", subscription: null }, 200);
  }
  const row = await env.DB.prepare(
    "SELECT tier_id, status, period_end, provider_ref, updated_at FROM subscriptions WHERE account_id = ? ORDER BY updated_at DESC LIMIT 1",
  )
    .bind(accountId)
    .first()
    .catch(() => null);
  const tier = planById(plan);
  const subscription = row
    ? {
        tier: String(row.tier_id || plan),
        status: String(row.status || ""),
        renewsAt: row.period_end ? String(row.period_end) : null,
        orderRef: row.provider_ref ? String(row.provider_ref) : null,
        updatedAt: row.updated_at ? String(row.updated_at) : null,
      }
    : { tier: plan, status: "active", renewsAt: null, orderRef: null, updatedAt: null };
  if (wantsHtml(request)) {
    const when = subscription.renewsAt
      ? `Your ${tier ? tier.name : plan} plan ${subscription.status || "active"} and its current period runs to ${subscription.renewsAt}.`
      : `Your ${tier ? tier.name : plan} plan is ${subscription.status || "active"}.`;
    const order = subscription.orderRef ? ` The order reference is ${subscription.orderRef}.` : "";
    return humanPage(
      "Manage your plan",
      `${when}${order} To end the renewal or ask for a refund, go through Waffo, the store this site sells on: write to us on the contact page with your order reference and we take it from there. Nothing else changes your plan.`,
      [
        ["Contact about this plan", "/contact/"],
        ["Make a nightcore", "/"],
        ["See the plans", "/pricing/"],
        ["Account", "/account/"],
      ],
      200,
    );
  }
  return json({ plan, subscription }, 200);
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

async function handleWebhook(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB) return json({ error: "db_unavailable" }, 503);
  if (!paymentsConfigured(env)) return json({ error: "payments_not_connected" }, 503);
  const raw = await request.text();
  const signature =
    request.headers.get("x-waffo-signature") ||
    request.headers.get("x-signature") ||
    request.headers.get("waffo-signature") ||
    "";
  /* Waffo signs every delivery with its own key; a bad one unlocks nothing. */
  const verified = await verifyWaffoWebhook(raw, signature, env);
  if (!verified) return json({ error: "invalid_signature" }, 400);

  let event = {};
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const data = event?.data?.order || event?.data?.object || event?.data || event?.order || {};
  /* Waffo orders carry the store they were placed in: an order from another
     store of the merchant account is not this site's sale (owner rule P25). */
  const orderStoreId = String(data?.storeId || data?.store?.id || "");
  if (orderStoreId && env.WAFFO_STORE_ID && orderStoreId !== String(env.WAFFO_STORE_ID)) {
    return json({ received: true, ignored: "other_store" });
  }
  const type = String(event?.type || event?.eventType || event?.event || "").toLowerCase();
  const status = String(data?.status || data?.orderStatus || data?.paymentStatus || "").toLowerCase();
  const externalId = String(data?.orderMerchantExternalId || data?.merchantExternalId || "");
  const parts = externalId.split("|");
  let accountId = String(parts[1] || data?.metadata?.account_id || "");
  const planFromExternal = String(parts[0] || "");
  const productId = String(data?.productId || data?.product?.id || "");
  const plan = planById(planFromExternal) && planFromExternal !== "free" ? planFromExternal : planByProduct(env, productId) || "";
  const cancelled = /refund|cancel|expire|fail|chargeback/.test(type) ||
    ["refunded", "canceled", "cancelled", "expired", "failed", "refund"].includes(status);
  const paid = /paid|succeed|complete|active|renew|payment/.test(type) ||
    ["paid", "completed", "succeeded", "active", "success"].includes(status);
  const amount = Number(data?.amountUsd ?? data?.amount_usd ?? data?.amount ?? data?.totalAmount ?? 0) || 0;
  const now = new Date().toISOString();
  const ref = String(data?.subscriptionId || data?.orderId || data?.id || "");
  const buyerEmail = String(
    data?.buyerEmail || data?.buyer_email || data?.email || data?.customerEmail || data?.customer_email || "",
  ).toLowerCase();
  const paidNow = paid && !cancelled;
  const eventStatus = cancelled ? "cancelled" : paid ? "paid" : "other";

  try {
    /* Owner, 2026-12-07 (order ORD_5EVhxeMfZUjSgnLm8NKCNL): every verified
       payment event is stored first, keyed by order ref, so a delivery whose
       session id is missing can still be reconciled later from this table. */
    if (ref) {
      await env.DB.prepare(
        `INSERT INTO waffo_payment_events
           (id, order_ref, event_type, tier_id, account_id, buyer_email, amount_usd, payload, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(order_ref) DO UPDATE SET
           event_type = excluded.event_type,
           tier_id = COALESCE(excluded.tier_id, waffo_payment_events.tier_id),
           account_id = COALESCE(excluded.account_id, waffo_payment_events.account_id),
           buyer_email = COALESCE(excluded.buyer_email, waffo_payment_events.buyer_email),
           amount_usd = excluded.amount_usd,
           payload = excluded.payload,
           status = excluded.status,
           updated_at = excluded.updated_at`,
      )
        .bind("wpe_" + randomHex(8), ref, type, plan || null, accountId || null, buyerEmail || null, amount, raw.slice(0, 8000), eventStatus, now, now)
        .run();
    }

    /* An order may arrive without a stored checkout session: match it by the
       provider ref this checkout wrote, then by the buyer's email. */
    if (paidNow && plan && !accountId && ref) {
      const byRef = await env.DB.prepare(
        "SELECT account_id FROM subscriptions WHERE provider_ref = ? ORDER BY updated_at DESC LIMIT 1",
      )
        .bind(ref)
        .first();
      accountId = String(byRef?.account_id || "");
      if (!accountId && buyerEmail) {
        const byEmail = await env.DB.prepare("SELECT id FROM accounts WHERE email = ? ORDER BY created_at ASC LIMIT 1")
          .bind(buyerEmail)
          .first();
        accountId = String(byEmail?.id || "");
      }
      if (accountId) {
        await env.DB.prepare("UPDATE waffo_payment_events SET account_id = ?, updated_at = ? WHERE order_ref = ?")
          .bind(accountId, now, ref)
          .run();
      }
    }

    if (paidNow && plan && accountId) {
      const existing = await env.DB.prepare(
        "SELECT id FROM subscriptions WHERE account_id = ? AND status = 'active'",
      )
        .bind(accountId)
        .first();
      if (existing) {
        await env.DB.prepare(
          "UPDATE subscriptions SET tier_id = ?, provider_ref = ?, updated_at = ? WHERE id = ?",
        )
          .bind(plan, ref, now, existing.id)
          .run();
      } else {
        await env.DB.prepare(
          "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, 'waffo', ?, 'active', NULL, ?, ?)",
        )
          .bind("sub_" + randomHex(8), accountId, plan, ref, now, now)
          .run();
      }
      // Owner, 2026-12-07: after the write, read the entitlement back and prove the
      // plan really changed. If it did not, log it and mark the session pending
      // reconciliation (a later webhook can retry it) — never leave a buyer on free.
      const checked = await planFor(env, accountId);
      if (checked !== plan) {
        console.error("entitlement_check_failed", { accountId, expected: plan, read: checked, ref });
        /* Owner, 2026-12-07 (orq_r1qhnpyi1a): repair before the response is sent —
           run the upsert once more, then read again; only if it still fails does
           the session get a pending reconciliation row for a later retry. */
        try {
          const existingRetry = await env.DB.prepare(
            "SELECT id FROM subscriptions WHERE account_id = ? AND status = 'active'",
          )
            .bind(accountId)
            .first();
          if (existingRetry) {
            await env.DB.prepare(
              "UPDATE subscriptions SET tier_id = ?, provider_ref = ?, updated_at = ? WHERE id = ?",
            )
              .bind(plan, ref, now, existingRetry.id)
              .run();
          } else {
            await env.DB.prepare(
              "INSERT INTO subscriptions (id, account_id, tier_id, provider, provider_ref, status, period_end, created_at, updated_at) VALUES (?, ?, ?, 'waffo', ?, 'active', NULL, ?, ?)",
            )
              .bind("sub_" + randomHex(8), accountId, plan, ref, now, now)
              .run();
          }
        } catch (retryError) {
          console.error("entitlement_retry_failed", { accountId, ref, retryError: String(retryError) });
        }
        const reread = await planFor(env, accountId);
        if (reread !== plan) {
          await env.DB.prepare(
            "INSERT INTO payment_reconciliations (id, account_id, tier_id, provider_ref, reason, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'entitlement_check_failed', 'pending', ?, ?)",
          )
            .bind("rec_" + randomHex(8), accountId, plan, ref, now, now)
            .run()
            .catch(() => undefined);
        }
      }
      const mode = waffoCredentials(env)?.environment === "prod" ? "live" : "test";
      await recordServerEvent(env, "checkout_completed", "/api/pay/webhook", { plan, mode, project: env.SHIPSITE_PROJECT_ID || undefined });
      await recordServerEvent(env, "purchase", "/api/pay/webhook", { plan, amount_usd: amount, mode, project: env.SHIPSITE_PROJECT_ID || undefined });
    } else if (cancelled && (accountId || ref)) {
      if (accountId) {
        await env.DB.prepare(
          "UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE account_id = ? AND status = 'active'",
        )
          .bind(now, accountId)
          .run();
      } else {
        await env.DB.prepare(
          "UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE provider_ref = ? AND status = 'active'",
        )
          .bind(now, ref)
          .run();
      }
      await recordServerEvent(env, "refund", "/api/pay/webhook", { plan, amount_usd: amount });
    }
  } catch (error) {
    console.error("webhook store failed", error);
    return json({ error: "store_failed" }, 500);
  }

  return json({ received: true });
}

/* -------------------------------------------------------------- IndexNow */

// The keyLocation file: search engines fetch it to verify ownership. The key
// is fixed across builds (backend/indexnow-key.mjs mirrors lib/indexnow.ts).
// Shipsite itself submits the site's URLs with this key on its own domain and
// with every new version (owner-accounts.md, IndexNow) — the Worker never
// calls api.indexnow.org.
async function handleIndexNow(request) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const { INDEXNOW_KEY } = await import("./indexnow-key.mjs");
  return new Response(INDEXNOW_KEY, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

export async function handleApi(request, env) {
  const url = new URL(request.url);
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);

  try {
    if (path === "/api/indexnow") return await handleIndexNow(request);
    if (path === "/api/_site/events") return await handleEvents(request, env);
    if (path === "/api/_site/contact") return await handleContact(request, env);
    if (path === "/api/auth/config") return json({ sign_in_ready: googleConfigured(env) });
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
    if (path === "/api/usage") return await handleUsage(request, env);
    if (path === "/api/download/grant") return await handleDownloadGrant(request, env);
    if (path === "/api/pay/plan") {
      /* The limits answer every caller with the limits of their own plan —
         the free one too — from the same numbers the Worker enforces. */
      const session = await currentSession(request, env);
      const plan = session ? await planFor(env, session.account_id) : "free";
      const limitsOf = (id) => TIER_LIMITS[tierOf(id)] || TIER_LIMITS.free;
      const plans = PLANS.map((entry) => ({ ...entry, limits: limitsOf(entry.id) }));
      return json({
        plans,
        free: plans[0],
        plan,
        limits: limitsOf(plan),
        currency: "USD",
        payments_connected: paymentsConfigured(env),
      });
    }
    if (path === "/api/pay/status") {
      const credentials = waffoCredentials(env);
      return json({
        keysBound: Boolean(credentials),
        mode: credentials?.environment === "prod" ? "live" : "test",
        /* Payment attribution: this site's own project and the product ids
           checkout charges with (owner-accounts.md). */
        project: env.SHIPSITE_PROJECT_ID || "",
        store: env.WAFFO_STORE_ID || "",
        products: catalogFor(env),
        /* Every successful charge the site has recorded itself, newest first —
           the site's own order book, what the payment reader reconciles
           against the provider's charges. A charge Waffo reports that no row
           here matches means a webhook delivery was lost. */
        siteRecords: await siteRecords(env),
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
