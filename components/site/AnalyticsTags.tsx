"use client";

import { useEffect } from "react";

import { siteConfig } from "@/lib/site-config";

/**
 * The owner's analytics tags, read from lib/site-config.json (`analyticsTags`),
 * which Shipsite keeps current from the owner's settings — a new id needs no
 * code change. It renders nothing: on the production build it appends the
 * vendor's script to <head>, and on a preview or a dev build it returns at
 * once, so QA's preview never reports a visit to the owner's accounts.
 *
 * GA4 is the one loader this effect owns, because its bootstrap is ordinary
 * code. Plausible, Microsoft Clarity and Cloudflare Web Analytics are written
 * into the built document by scripts/inject-analytics-tags.mjs (postbuild) on
 * every page: adding them here as well put two loaders of the same vendor on
 * the page, which threw `a[c] is not a function` in the console on every load.
 *
 * No string here is evaluated: the only address it names is GA4's loader.
 */
const GA4_LOADER = "https://www.googletagmanager.com/gtag/js?id=";

type Gtag = (...args: unknown[]) => void;

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: Gtag;
  /** Set once the tags have been handled, so a client-side navigation that
   * remounts this component never inserts a second copy of them. */
  __shipsiteAnalyticsTags?: boolean;
};

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;

    const tags = siteConfig.analyticsTags;
    if (!tags) return;

    const w = window as unknown as AnalyticsWindow;
    if (w.__shipsiteAnalyticsTags) return;
    w.__shipsiteAnalyticsTags = true;

    const head = document.head;
    const loaded = (src: string) =>
      Array.from(head.querySelectorAll("script[src]")).some(
        (element) => element.getAttribute("src") === src,
      );

    if (tags.ga4 && !loaded(GA4_LOADER + encodeURIComponent(tags.ga4))) {
      const dataLayer: unknown[] = w.dataLayer ?? (w.dataLayer = []);
      // The vendor's own bootstrap, written as ordinary code: queue every
      // call until gtag.js arrives and reads the queue. `arguments` is what
      // gtag.js expects a dataLayer entry to be.
      w.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        dataLayer.push(arguments as unknown as unknown[]);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);

      const loader = document.createElement("script");
      loader.async = true;
      loader.src = GA4_LOADER + encodeURIComponent(tags.ga4);
      head.appendChild(loader);
    }
  }, []);

  return null;
}

export default AnalyticsTags;
