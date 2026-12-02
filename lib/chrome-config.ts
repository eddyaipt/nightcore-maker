import { gatedRoute } from "./launch-state";
import { siteConfig, type Route, type SiteConfig } from "./site-config";

/**
 * Exactly what the header and the footer render, and nothing else.
 *
 * The chrome used to be handed the whole site config, so every page's payload
 * carried the entire route registry — including doors this launch does not
 * offer (sign-in while there is no sign-in, checkout while nothing is for sale).
 * The links are resolved here, once, with the same `gatedRoute` rule the chrome
 * used to apply while rendering, so a page ships only the links it shows.
 */
export type ChromeLink = { label: string; href: string };
export type ChromeFooterGroup = { title: string; links: ChromeLink[] };

export type ChromeConfig = {
  brandName: string;
  brandLogo?: string;
  language?: string;
  footerNote?: string;
  nav: ChromeLink[];
  footerGroups: ChromeFooterGroup[];
  /** Public pages the footer lists after the curated groups. */
  pages: ChromeLink[];
  /** The most recent `lastModified` in the route registry. */
  siteUpdated?: string;
};

function chromeFrom(config: SiteConfig): ChromeConfig {
  const nav = (config.nav ?? [])
    .map((link) => ({ label: link.label, href: link.href }))
    .filter((link) => !gatedRoute(link.href));

  const footerGroups = (config.footerGroups ?? [])
    .map((group) => ({
      title: group.title,
      links: group.links
        .map((link) => ({ label: link.label, href: link.href }))
        .filter((link) => !gatedRoute(link.href)),
    }))
    .filter((group) => group.links.length > 0);

  const linked = new Set(footerGroups.flatMap((group) => group.links.map((link) => link.href)));
  // A page the footer already lists by name is not listed a second time under
  // "Pages": one policy, one name, one link (the refund page used to appear
  // twice, once as /refund/ and once as /refunds/).
  const named = new Set(footerGroups.flatMap((group) => group.links.map((link) => link.label)));
  const seen = new Set<string>();
  const pages: ChromeLink[] = [];
  for (const route of (config.routes ?? []) as Route[]) {
    const href = route.path;
    const label = route.navLabel || href;
    if (seen.has(label) || linked.has(href) || named.has(label) || gatedRoute(href)) continue;
    seen.add(label);
    pages.push({ label, href });
  }

  const siteUpdated = (config.routes ?? [])
    .map((route) => route.lastModified)
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .sort()
    .pop();

  return {
    brandName: config.brandName,
    brandLogo: config.brandLogo ?? undefined,
    language: config.language ?? undefined,
    footerNote: config.footerNote ?? undefined,
    nav,
    footerGroups,
    pages,
    siteUpdated,
  };
}

export const chromeConfig: ChromeConfig = chromeFrom(siteConfig);
