import { handleApi } from "./backend/api.mjs";

// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// - Every site goes live on its *.workers.dev address before its domain does,
//   so the same page answers at two permanent-looking URLs: the address search
//   engines first indexed and visitors copied, and the domain the owner chose.
//   In production, once NEXT_PUBLIC_SITE_URL names another host, a request on
//   *.workers.dev moves to the same path and query there — 301 for a page or a
//   crawler, 308 for the rest so a method and a body survive (a webhook keeps
//   its body). The preview and the dev Worker (NEXT_PUBLIC_SITE_URL is their
//   own workers.dev address, or they run with SHIPSITE_ENVIRONMENT=preview)
//   never redirect, and neither does a local host.
export function canonicalHostRedirectFor(requestUrl, method, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production") return null;
  let url;
  let canonical;
  try { url = new URL(requestUrl); } catch { return null; }
  try { canonical = new URL(String(env.NEXT_PUBLIC_SITE_URL ?? "").trim()); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (host !== "workers.dev" && !host.endsWith(".workers.dev")) return null;
  if (!canonical.hostname || canonical.hostname.toLowerCase() === host) return null;
  url.protocol = canonical.protocol;
  url.hostname = canonical.hostname;
  url.port = canonical.port;
  return {
    location: url.toString(),
    status: method === "GET" || method === "HEAD" ? 301 : 308,
  };
}

// - Legal/contact slugs visitors and crawlers still type but this site never
//   had (/imprint, /impressum, /contact-us answered 404 — clarity session
//   2026-12-14) move to the pages that exist here: the terms document and
//   the contact page. Exact match on the lowercased path with the trailing
//   slash normalized away; the query string survives (url.pathname is the
//   only thing rewritten). Always 308 so a method and a body survive, and
//   unmatched paths fall through to handleApi / ASSETS untouched.
const legacyPaths = {
  "/imprint": "/terms/",
  "/impressum": "/terms/",
  "/contact-us": "/contact/",
};

export function legacyPathRedirectFor(requestUrl, method) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  const key = (url.pathname.replace(/\/+$/, "") || "/").toLowerCase();
  const target = legacyPaths[key];
  if (!target) return null;
  url.pathname = target;
  return {
    location: url.toString(),
    status: 308,
  };
}

/* --------------------------------------------------- POST /api/_site/events */

// The site's own funnel record, served by this Worker itself — never a Pages
// Function or a file under _site. Rows go to shipsite_events (migration 0004)
// through the DB binding, for the fixed project SHIPSITE_PROJECT_ID holds.
const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;

// Events only this Worker's own server code may write: a browser cannot claim
// a sale, a refund or a trial settlement. Any browser-sent one of these is
// refused with 400 and stores nothing (run_qa_checks posts checkout_completed
// and expects the 400).
const SERVER_ONLY_EVENTS = new Set([
  "purchase",
  "refund",
  "first_paid_use",
  "checkout_started",
  "checkout_completed",
  "checkout_expired",
  "checkout_error",
  "payment_failed",
  "paid_task",
  "trial_task",
]);

// On external entrances only these landing parameters survive, each a short
// plain label. Never a raw URL, a query string or a visitor identifier.
const UTM_KEYS = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_content"]);
const SHORT_LABEL = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;

function eventJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function eventHex(bytes) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (value) => value.toString(16).padStart(2, "0")).join("");
}

function eventHashString(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return hash;
}

// Shipsite's own checks (headers) and any automated browser (agent signature)
// are nobody's visit: their events carry props.probe = 1 and are never counted
// as the owner's record.
function probeRequest(request) {
  if (request.headers.get("x-shipsite-probe") === "1") return true;
  if (request.headers.get("x-shipsite-qa-visit")) return true;
  return /headless|puppeteer|playwright|webdriver|phantomjs/i.test(request.headers.get("user-agent") || "");
}

// Do Not Track / Global Privacy Control: the aggregate mode's privacy page
// promises these browsers are not counted. Probe traffic is kept for QA.
function privacyOptedOut(request) {
  return request.headers.get("dnt") === "1" || request.headers.get("sec-gpc") === "1";
}

// The few props an event may carry: short flat values, never what the visitor
// typed or uploaded.
function boundedProps(value) {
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

// An external entrance keeps only the allowlisted landing labels.
function entranceProps(value) {
  const out = {};
  if (value?.entrance === true) out.entrance = true;
  if (typeof value?.referrer === "string" && /^[a-z0-9.-]{1,80}$/i.test(value.referrer)) {
    out.referrer = value.referrer.toLowerCase();
  }
  for (const key of UTM_KEYS) {
    const raw = value?.[key];
    if (typeof raw === "string" && SHORT_LABEL.test(raw)) out[key] = raw.toLowerCase();
  }
  return out;
}

async function handleSiteEvents(request, env) {
  if (request.method !== "POST") return eventJson({ error: "method_not_allowed" }, 405);
  let body;
  try {
    body = await request.json();
  } catch {
    return eventJson({ error: "invalid_json" }, 400);
  }
  const name = typeof body?.name === "string" ? body.name : "";
  if (!EVENT_NAME.test(name)) return eventJson({ error: "invalid_name" }, 400);
  if (SERVER_ONLY_EVENTS.has(name)) return eventJson({ error: "server_event" }, 400);
  const probe = probeRequest(request);
  if (!probe && privacyOptedOut(request)) return eventJson({ ok: true, dropped: "privacy" }, 202);
  if (!env.DB) return eventJson({ error: "db_unavailable" }, 503);

  const rawProps = body?.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
  const path = String(body?.path || "/").slice(0, 200) || "/";
  const props =
    name === "page_view" && rawProps.entrance === true ? entranceProps(rawProps) : boundedProps(rawProps);
  if (probe) props.probe = 1;

  const now = new Date().toISOString();
  const visitor = String(
    request.headers.get("x-shipsite-qa-visit") ||
      request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-forwarded-for") ||
      "unknown",
  ).slice(0, 64);
  const rateKey = "evt_" + Math.abs(eventHashString(visitor)).toString(16);
  try {
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM shipsite_event_rate WHERE visitor_key = ? AND at > ?",
    )
      .bind(rateKey, new Date(Date.now() - 60_000).toISOString())
      .first();
    if (recent && Number(recent.n) >= 120) return eventJson({ error: "rate_limited" }, 429);
    await env.DB.prepare("INSERT INTO shipsite_event_rate (visitor_key, at) VALUES (?, ?)")
      .bind(rateKey, now)
      .run();
  } catch {
    // A missing rate table must not lose the event.
  }

  // The visit id only when the page sent a real one (session mode after
  // consent); aggregate mode sends none and nothing else is accepted.
  const sid = typeof body?.sid === "string" && /^[0-9a-f]{16}$/.test(body.sid) ? body.sid : "";
  const id = "evt_" + eventHex(8);
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, name, path, JSON.stringify(props), now, sid)
      .run();
  } catch {
    // A database migrated before the visit id column must still keep the event.
    try {
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(id, name, path, JSON.stringify(props), now)
        .run();
    } catch (error) {
      console.error("event insert failed", error);
      return eventJson({ error: "store_failed" }, 500);
    }
  }

  // Rows older than 90 days go as the door is used; deleting them at scale
  // still needs the owner's explicit consent.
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
  return eventJson({ ok: true, id }, 202);
}

export default {
  async fetch(request, env) {
    const canonical = canonicalHostRedirectFor(request.url, request.method, env);
    if (canonical) {
      // One hop, already on https: a plain-http workers.dev request is moved
      // straight to the domain instead of to https on the temporary host.
      return new Response(null, { status: canonical.status, headers: { Location: canonical.location, "Cache-Control": "public, max-age=3600" } });
    }
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const legacy = legacyPathRedirectFor(request.url, request.method);
    if (legacy) {
      const headers = { Location: legacy.location, "Cache-Control": "public, max-age=3600" };
      if (env.SHIPSITE_ENVIRONMENT === "preview") headers["X-Robots-Tag"] = "noindex, nofollow";
      return new Response(null, { status: legacy.status, headers });
    }
    if (new URL(request.url).pathname.replace(/\/+$/, "") === "/api/_site/events") {
      return await handleSiteEvents(request, env);
    }
    const apiResponse = await handleApi(request, env);
    const response = apiResponse ?? (await env.ASSETS.fetch(request));
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; font-src 'self' https://fonts.gstatic.com; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://pay.waffo.net`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
