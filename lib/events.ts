/**
 * The site's own funnel record.
 *
 * Every event is a name plus a handful of flat props, and the whole set is the
 * one the approved PRD measures: page_view (with `entrance`, the first view of
 * a tab), task_start (a readable song was chosen or dropped), task_complete (a
 * render finished) and export (a file was downloaded).
 *
 * `track` mirrors the event to the analytics platform the config names, when
 * one is loaded, and always posts it to the site's own Worker at
 * /api/_site/events, which stores it in D1. Nothing here carries a file, a
 * file name, an email address or anything else that identifies the visitor;
 * the props are the few fields the plan reads.
 */

export type EventProps = Record<string, string | number | boolean>;

export type TrackedEvent = { name: string; path: string; at: string; props: EventProps };

declare global {
  interface Window {
    __shipsiteEvents?: TrackedEvent[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (name: string, options?: { props?: EventProps }) => void;
    clarity?: (...args: unknown[]) => void;
  }
}

const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;
const ENTRANCE_KEY = "shipsite:entrance";
const LANDING_KEY = "shipsite:landing";
const SEEN_KEY = "shipsite:first-seen";
const SID_KEY = "shipsite:sid";

function storage(area: "local" | "session"): Storage | null {
  try {
    return area === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The first page view of a tab, or the first after arriving on a later day. */
function isEntrance(): boolean {
  const session = storage("session");
  if (!session) return true;
  try {
    if (session.getItem(ENTRANCE_KEY) === "1") return false;
    session.setItem(ENTRANCE_KEY, "1");
    session.setItem(LANDING_KEY, window.location.pathname || "/");
  } catch {
    /* private mode: the view is still reported */
  }
  return true;
}

/**
 * True when this visitor has been here on an earlier day: the day first seen,
 * kept in local storage, is not today. The tool's returning-visitor note reads
 * the same check the page view reports.
 */
export function isReturning(): boolean {
  const local = storage("local");
  const today = new Date().toISOString().slice(0, 10);
  if (!local) return false;
  try {
    const seen = local.getItem(SEEN_KEY);
    if (!seen) {
      local.setItem(SEEN_KEY, today);
      return false;
    }
    return seen !== today;
  } catch {
    return false;
  }
}

/**
 * The visit's id: one per tab, made on its first event and kept in session
 * storage, so every event of a visit (its page view, the song it rendered, the
 * file it exported, the checkout it opened) can be read back as one record.
 * It says nothing about who the visitor is.
 */
function visitId(): string {
  const session = storage("session");
  try {
    const kept = session?.getItem(SID_KEY);
    if (kept) {
      writeVisitCookie(kept);
      return kept;
    }
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    session?.setItem(SID_KEY, id);
    writeVisitCookie(id);
    return id;
  } catch {
    return "";
  }
}

/**
 * The same id as a first-party cookie (a session cookie), so a link the Worker
 * answers — the checkout — can tie the purchase back to this visit without the
 * page having to re-render its href on the client.
 */
function writeVisitCookie(id: string): void {
  if (typeof document === "undefined" || !id) return;
  const current = document.cookie.match(/(?:^|;\s*)ncr_visit=([a-z0-9]+)/);
  if (current && current[1] === id) return;
  document.cookie = "ncr_visit=" + id + "; Path=/; SameSite=Lax";
}

/** The visit's id, for the links that carry the funnel into the Worker. */
export function currentVisitId(): string {
  if (typeof window === "undefined") return "";
  return visitId();
}

export function track(name: string, props: EventProps = {}): void {
  if (typeof window === "undefined" || !EVENT_NAME.test(name)) return;
  const path = window.location.pathname || "/";
  const event: TrackedEvent = { name, path, at: new Date().toISOString(), props };
  window.__shipsiteEvents = window.__shipsiteEvents ?? [];
  window.__shipsiteEvents.push(event);
  try {
    window.gtag?.("event", name, props);
  } catch {
    /* no tag loaded */
  }
  try {
    window.plausible?.(name, { props });
  } catch {
    /* no tag loaded */
  }
  try {
    window.clarity?.("set", "funnel_step", name);
  } catch {
    /* no tag loaded */
  }
  const body = JSON.stringify({ name, path, props, sid: visitId() });
  try {
    if (typeof navigator.sendBeacon === "function") {
      const beacon = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/_site/events", beacon)) return;
    }
  } catch {
    /* fall through to fetch */
  }
  void fetch("/api/_site/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => {
    /* the visit goes on without the event */
  });
}

/* ------------------------------------------------------------- checkout */

/** How a buyer pays for a tier: the billing period the checkout charges for. */
export type CheckoutInterval = "monthly" | "yearly";

/**
 * The two points of the checkout funnel, kept in one handler so both start
 * reporting the moment checkout opens: `checkout_started` where a buy action
 * leads into checkout, `checkout_completed` at the one place a finished
 * purchase is confirmed (the payment return). Props are the tier and the
 * period only — nothing that names the buyer.
 */
export function checkoutStarted(tier: string, interval: CheckoutInterval): void {
  reportCheckout("checkout_started", tier, interval);
}

export function checkoutCompleted(tier: string, interval: CheckoutInterval): void {
  reportCheckout("checkout_completed", tier, interval);
}

function reportCheckout(
  name: "checkout_started" | "checkout_completed",
  tier: string,
  interval: CheckoutInterval,
): void {
  if (!tier) return;
  track(name, { tier, interval });
}

/** A buy action was pressed: the moment the paid offer was taken up. */
export function ctaClicked(tier: string, interval: CheckoutInterval, where: string): void {
  if (!tier) return;
  track("cta_click", { tier, interval, where });
}

/** The page view every page reports; `entrance` marks the tab's first one. */
export function trackPageView(): void {
  if (typeof window === "undefined") return;
  const entrance = isEntrance();
  track("page_view", entrance ? { entrance: true, returning: isReturning() } : { entrance: false });
}
