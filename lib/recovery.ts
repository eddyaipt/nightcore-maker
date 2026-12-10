"use client";

// Abandoned-checkout recovery (owner request orq_r1mzy6fw1g, conversion check step 8):
// when a visitor clicks a checkout button and does not pay, the plan they left is
// remembered in this browser only (first-party localStorage, no identifier, no
// server row). A later visit may ask — once per abandoned checkout, with the
// visitor's own consent before anything happens — whether to pick that checkout
// back up. No countdown, no invented offer: the resume link is the same
// /api/pay/checkout the plan's own button uses, at the contract's price.

export type AbandonedCheckout = {
  plan: string;
  offer: string;
  moment: string;
  at: string;
};

const ABANDONED_KEY = "nightcore_abandoned_checkout";
const DONE_KEY = "nightcore_recovery_done";
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** The contract's monthly prices, used only to name the plan honestly in the recovery ask. */
export const RECOVERY_PLAN_PRICE: Record<string, string> = { plus: "$2.99/month", studio: "$4.99/month" };

function readAbandoned(): AbandonedCheckout | null {
  try {
    const raw = window.localStorage.getItem(ABANDONED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AbandonedCheckout>;
    if (!parsed || typeof parsed.plan !== "string") return null;
    if (!/^[a-z][a-z0-9-]{0,19}$/.test(parsed.plan)) return null;
    if (typeof parsed.at !== "string" || Date.now() - Date.parse(parsed.at) > MAX_AGE_MS) {
      window.localStorage.removeItem(ABANDONED_KEY);
      return null;
    }
    return { plan: parsed.plan, offer: parsed.offer ?? "", moment: parsed.moment ?? "", at: parsed.at };
  } catch {
    return null;
  }
}

/** Records the checkout a visitor leaves unfinished, from the checkout button's own funnel marks. */
export function installAbandonedCheckoutWatch(): () => void {
  if (typeof document === "undefined") return () => {};
  const onClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const cta = target.closest("[data-shipsite-cta]");
    if (!cta || !cta.hasAttribute("data-shipsite-checkout")) return;
    const plan = cta.getAttribute("data-product") ?? "";
    if (!/^[a-z][a-z0-9-]{0,19}$/.test(plan)) return;
    try {
      const abandoned: AbandonedCheckout = {
        plan,
        offer: cta.getAttribute("data-shipsite-offer") ?? "",
        moment: cta.getAttribute("data-shipsite-moment") ?? "",
        at: new Date().toISOString(),
      };
      window.localStorage.setItem(ABANDONED_KEY, JSON.stringify(abandoned));
      window.localStorage.removeItem(DONE_KEY);
    } catch {
      /* storage may be unavailable; recovery is best-effort */
    }
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick);
}

/**
 * The checkout to recover, if one is waiting and has not had its one recovery ask.
 * A paid return clears the record instead of recovering.
 */
export function abandonedCheckoutToRecover(): AbandonedCheckout | null {
  if (typeof window === "undefined") return null;
  try {
    const search = new URLSearchParams(window.location.search);
    if (window.location.pathname.startsWith("/checkout") && search.get("state") === "success") {
      // The visitor paid: nothing abandoned, nothing to recover.
      window.localStorage.removeItem(ABANDONED_KEY);
      window.localStorage.removeItem(DONE_KEY);
      return null;
    }
    if (window.localStorage.getItem(DONE_KEY)) return null;
    return readAbandoned();
  } catch {
    return null;
  }
}

/** Ends the recovery cycle for this checkout: it is asked once, then left alone. */
export function markRecoveryDone(plan: string): void {
  try {
    window.localStorage.setItem(DONE_KEY, JSON.stringify({ plan, at: new Date().toISOString() }));
    window.localStorage.removeItem(ABANDONED_KEY);
  } catch {
    /* best-effort */
  }
}
