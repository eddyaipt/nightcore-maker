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
  !deferred.has("google_sign_in") && facts.runtimeCapabilityTruth?.authE2E === true;

/** Nothing can be bought until the payment platform is connected. */
export const salesOpen =
  !deferred.has("payment_platform") &&
  facts.publicSalesAllowed === true &&
  facts.runtimeCapabilityTruth?.billingE2E === true;
