import { siteConfig } from "./site-config";

/**
 * What the site can actually do today, read from the approved config instead of
 * assumed by the pages. The site launches free-first: the owner has no domain,
 * Google sign-in client or payment platform connected yet, which the config
 * records as `freeFirstLaunch` (the parts still deferred), `publicSalesAllowed`
 * false and a capability probe that has not passed auth or billing end to end.
 *
 * So the free tool needs no account and there is nothing to buy. When those
 * accounts are connected the config changes, and the sign-in and checkout
 * controls come back with it.
 */
type LaunchFacts = {
  publicSalesAllowed?: boolean;
  freeFirstLaunch?: { reason?: string; deferred?: string[] } | null;
  runtimeCapabilityTruth?: { authE2E?: boolean; billingE2E?: boolean } | null;
};

const facts = siteConfig as unknown as LaunchFacts;
const deferred = new Set(facts.freeFirstLaunch?.deferred ?? []);

/** Google sign-in is offered only once the owner's client is connected. */
export const signInAvailable =
  !deferred.has("google_sign_in") &&
  (facts.runtimeCapabilityTruth?.authE2E ?? true);

/**
 * Plus is on sale: the owner opened it at $6.99/month and $69/year and the
 * Worker's Waffo checkout answers. The free lane stays usable in the browser
 * with no account, which is what the paid tier unlocks more of.
 */
export const salesOpen =
  !deferred.has("payment_platform") &&
  facts.publicSalesAllowed !== false &&
  (facts.runtimeCapabilityTruth?.billingE2E ?? true);

/**
 * A route that exists only for a feature the owner has not switched on yet:
 * the sign-in page while there is no sign-in, the checkout page while nothing
 * is on sale. Free-first launch means free use needs no account and there is
 * nothing to buy, so the site links to neither: its chrome, its copy and its
 * plan cards say nothing is for sale today instead of offering a door. The
 * pages themselves stay (they explain the state) and every link comes back
 * with `signInAvailable` / `salesOpen`.
 */
export function gatedRoute(href: string): boolean {
  const path = (href.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";
  if (!signInAvailable && (path === "/login" || path === "/account")) return true;
  if (!salesOpen && path === "/checkout") return true;
  return false;
}
