"use client";

// The site's one event helper (owner-accounts.md, "Events"): every event goes
// through track() — pushed to window.__shipsiteEvents, forwarded to the
// analytics platforms the page loaded (production builds only), and POSTed to
// the site's own Worker at /api/_site/events. The site measures in "aggregate"
// mode (lib/site-config.json runtimePrivacy.analytics), so no sid is sent and
// nothing is kept in the browser to identify a visit.

type Props = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    __shipsiteEvents?: Array<Record<string, unknown>>;
    __shipsiteFunnel?: unknown;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (name: string, opts?: { props?: Props }) => void;
    clarity?: (...args: unknown[]) => void;
  }
}

function isProductionBuild(): boolean {
  return process.env.NEXT_PUBLIC_BUILD_ENV === "production";
}

function currentPath(): string {
  return typeof window === "undefined" ? "/" : window.location.pathname;
}

function sendToWorker(name: string, path: string, props: Props): void {
  if (typeof navigator === "undefined") return;
  const body = JSON.stringify({ name, path, props });
  const url = "/api/_site/events";
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: "application/json" }))) {
      return;
    }
  } catch {
    /* fall through to fetch */
  }
  void fetch(url, { method: "POST", body, keepalive: true }).then((r) => r.body?.cancel()).catch(() => {});
}

export function track(name: string, props: Props = {}): void {
  if (typeof window === "undefined") return;
  const path = currentPath();
  const at = new Date().toISOString();
  (window.__shipsiteEvents = window.__shipsiteEvents ?? []).push({ name, path, at });
  if (isProductionBuild()) {
    try {
      window.gtag?.("event", name, props);
    } catch {}
    try {
      window.plausible?.(name, { props });
    } catch {}
    try {
      window.clarity?.("event", name);
      window.clarity?.("set", "funnel_step", name);
    } catch {}
  }
  sendToWorker(name, path, props);
}

// page_view on every page view, with {entrance: true} when it opens a visit:
// the referrer is empty or another host, and the page was not reloaded.
export function reportPageView(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  let entrance = true;
  try {
    const ref = document.referrer;
    const otherHost = !ref || new URL(ref).host !== window.location.host;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const reloaded = nav?.type === "reload";
    entrance = otherHost && !reloaded;
  } catch {
    entrance = true;
  }
  track("page_view", entrance ? { entrance: true } : {});
}

// The tool's attempt id: in-memory only, made new for each page load.
export function newAttemptId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function installShipsiteFunnel(trackFn: typeof track): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__shipsiteFunnel) return;
  var MOMENTS = ["wait", "limit", "result", "export", "return", "page"];
  var TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
  var VARIANT = /^(?:[a-z0-9][a-z0-9_.-]{0,39}|[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7}(?:,[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7})*)$/;
  var ref = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) {
    return b.toString(16).padStart(2, "0");
  }).join("");
  var state: { version: string; ref: string; events: Array<Record<string, unknown>> } = { version: "selling-funnel.v1", ref: ref, events: [] };
  window.__shipsiteFunnel = state;
  function own(el: Element): Record<string, string> {
    var out: Record<string, string> = {};
    var moment = el.getAttribute("data-shipsite-moment");
    if (moment && MOMENTS.indexOf(moment) >= 0) out.moment = moment;
    var offer = el.getAttribute("data-shipsite-offer");
    if (offer && TAG.test(offer)) out.offer_id = offer;
    var variant = el.getAttribute("data-shipsite-variant");
    if (variant && variant.length <= 80 && VARIANT.test(variant)) out.variant = variant;
    return out;
  }
  function tagsOf(el: Element): Record<string, string> {
    var out = own(el);
    var wall = el.closest("[data-shipsite-paywall]");
    if (wall && wall !== el) {
      var w = own(wall);
      for (var key in w) if (!(key in out)) out[key] = w[key];
    }
    return out;
  }
  function report(name: string, props: Record<string, string>): void {
    var body = Object.assign({}, props, { ref: ref });
    state.events.push({ name: name, props: body, at: new Date().toISOString() });
    try {
      trackFn(name, body);
    } catch {}
  }
  function decorate(a: Element): void {
    if (!a || !a.getAttribute || !a.getAttribute("href")) return;
    try {
      var url = new URL(a.getAttribute("href") as string, location.href);
      if (url.origin !== location.origin) return;
      var t = tagsOf(a);
      url.searchParams.set("sfr", ref);
      if (t.offer_id) url.searchParams.set("offer", t.offer_id);
      if (t.variant) url.searchParams.set("variant", t.variant);
      if (t.moment) url.searchParams.set("moment", t.moment);
      var next = url.pathname + url.search + url.hash;
      if (a.getAttribute("href") !== next) a.setAttribute("href", next);
    } catch {}
  }
  function shown(el: Element): boolean {
    if (el.closest("[hidden]") || el.closest('[aria-hidden="true"]')) return false;
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    var s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity || 1) > 0;
  }
  var showing = new WeakSet();
  function scan(): void {
    document.querySelectorAll("[data-shipsite-paywall]").forEach(function (el) {
      var now = shown(el);
      if (now && !showing.has(el)) {
        showing.add(el);
        report("paywall_shown", tagsOf(el));
      } else if (!now && showing.has(el)) showing.delete(el);
    });
    document.querySelectorAll("a[data-shipsite-cta]").forEach(decorate);
  }
  document.addEventListener(
    "click",
    function (event) {
      var el =
        event.target && (event.target as Element).closest
          ? (event.target as Element).closest("[data-shipsite-cta]")
          : null;
      if (!el) return;
      var a = el.closest("a[href]");
      if (a) decorate(a);
      report("cta_click", tagsOf(el));
    },
    true,
  );
  var pending = false;
  function later(): void {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      scan();
    });
  }
  new MutationObserver(later).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["hidden", "class", "style", "open", "data-state", "aria-hidden"],
  });
  document.addEventListener("transitionend", later, true);
  document.addEventListener("animationend", later, true);
  window.addEventListener("load", later);
  scan();
}
