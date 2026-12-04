import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { CheckoutPage } from "./CheckoutPage";
import { ContactPage } from "./ContactPage";
import { PricingPage } from "./PricingPage";
import { AlternativesPage } from "./AlternativesPage";
import { WhatIsNightcorePage } from "./WhatIsNightcorePage";
import { PrivacyPage } from "./PrivacyPage";
import { RefundPage } from "./RefundPage";
import { TermsPage } from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/checkout/": CheckoutPage,
  "/contact/": ContactPage,
  "/pricing/": PricingPage,
  "/nightcore-maker-alternatives/": AlternativesPage,
  "/what-is-nightcore/": WhatIsNightcorePage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/refunds/": RefundPage,
  "/terms/": TermsPage,
};

