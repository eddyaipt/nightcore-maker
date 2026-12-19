import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import SpeedUpSongPage from "./SpeedUpSongPage";
import ToolPresetPage from "./ToolPresetPage";
import GuidePage from "./GuidePage";
import AccountPage from "./AccountPage";
import CheckoutPage from "./CheckoutPage";
import ContactPage from "./ContactPage";
import LoginPage from "./LoginPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";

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
  "/speed-up-song/": SpeedUpSongPage,
  "/what-is-nightcore/": GuidePage,
  "/daycore/": ToolPresetPage,
  "/slowed-and-reverb/": ToolPresetPage,
  "/pitch-shifter/": ToolPresetPage,
  "/account/": AccountPage,
  "/checkout/": CheckoutPage,
  "/contact/": ContactPage,
  "/login/": LoginPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/refunds/": RefundPage,
  "/terms/": TermsPage,
};

