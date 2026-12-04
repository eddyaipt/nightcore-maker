import { siteConfig } from "./site-config";

/**
 * What the site can actually do today, read from the approved config instead of
 * assumed by the pages.
 *
 * The owner has connected the site's domain, Google sign-in and the payment
 * platform, and the platform wrote that into the config's selling fields:
 * `runtimeRequirements.requiresBilling` true (a paid plan is part of this
 * product), `publicSalesAllowed` true (the owner sells) and nothing deferred in
 * `freeFirstLaunch`. So the header offers Sign in with Google and every paid
 * plan on the pricing page leads to its own checkout.
 *
 * A capability probe that has not recorded an end-to-end pass is not a reason to
 * hide a door the owner opened: QA measures the real sign-in start and the real
 * checkout on the preview, and the Worker answers 409 / a human page of the site
 * when a key is not there yet.
 */
type LaunchFacts = {
  publicSalesAllowed?: boolean;
  freeFirstLaunch?: { reason?: string; deferred?: string[] } | null;
  runtimeRequirements?: { requiresAuth?: boolean; requiresBilling?: boolean } | null;
};

const facts = siteConfig as unknown as LaunchFacts;
const deferred = new Set(facts.freeFirstLaunch?.deferred ?? []);
const sellsPaidPlans = facts.runtimeRequirements?.requiresBilling === true;

/** Google sign-in is offered while no part of it is deferred: the owner's client
 *  is connected, and the paid plan (or the account itself) needs it. */
export const signInAvailable =
  !deferred.has("google_sign_in") &&
  (sellsPaidPlans ||
    facts.runtimeRequirements?.requiresAuth === true ||
    facts.publicSalesAllowed === true);

/** Nothing can be bought until the owner opens sales. */
export const salesOpen =
  !deferred.has("payment_platform") && facts.publicSalesAllowed === true;

/**
 * A route that exists only for a feature the owner has not switched on yet:
 * the sign-in page while there is no sign-in, the checkout page while nothing
 * is on sale. Every link comes back with `signInAvailable` / `salesOpen`, so a
 * door the owner closed is not offered, and one the owner opened is.
 */
export function gatedRoute(href: string): boolean {
  const path = (href.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";
  if (!signInAvailable && path === "/login") return true;
  if (!salesOpen && path === "/checkout") return true;
  return false;
}
