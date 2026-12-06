"use client";

import { useEffect } from "react";

import { siteConfig } from "@/lib/site-config";

/**
 * The owner's analytics tags, read from lib/site-config.json (`analyticsTags`),
 * which Shipsite keeps current from the owner's settings — a new id needs no
 * code change. It renders nothing: on the production build it appends each
 * vendor's script to <head>, and on a preview or a dev build it returns at
 * once, so QA's preview never reports a visit to the owner's accounts.
 *
 * A production build already carries GA4, Clarity, Cloudflare Web Analytics
 * and Plausible in the document itself (scripts/inject-analytics-tags.mjs,
 * postbuild), so this effect leaves alone any vendor whose loader is already in
 * <head> — loading it a second time would count every visit twice.
 *
 * The vendor bootstrap is ordinary code, never script text: no string here is
 * evaluated, and the only addresses it names are the four vendors' loaders.
 */
const GA4_LOADER = "https://www.googletagmanager.com/gtag/js?id=";
const CLARITY_LOADER = "https://www.clarity.ms/tag/";
const CLOUDFLARE_BEACON =
  "https://static.cloudflareinsights.com/beacon.min.js";

type Gtag = (...args: unknown[]) => void;
type Clarity = { (...args: unknown[]): void; q?: unknown[][] };

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: Gtag;
  clarity?: Clarity;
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

    const ga4Src = tags.ga4
      ? GA4_LOADER + encodeURIComponent(tags.ga4)
      : "";
    if (tags.ga4 && !loaded(ga4Src)) {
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

    if (tags.clarity) {
      const src = CLARITY_LOADER + encodeURIComponent(tags.clarity);
      if (!loaded(src)) {
        if (!w.clarity) {
          const queue: unknown[][] = [];
          const clarity: Clarity = (...args) => {
            queue.push(args);
          };
          clarity.q = queue;
          w.clarity = clarity;
        }

        const loader = document.createElement("script");
        loader.async = true;
        loader.src = src;
        head.appendChild(loader);
      }
    }

    if (tags.cloudflare && !loaded(CLOUDFLARE_BEACON)) {
      const beacon = document.createElement("script");
      beacon.defer = true;
      beacon.src = CLOUDFLARE_BEACON;
      beacon.setAttribute(
        "data-cf-beacon",
        JSON.stringify({ token: tags.cloudflare }),
      );
      head.appendChild(beacon);
    }

    if (tags.plausible?.src && !loaded(tags.plausible.src)) {
      const loader = document.createElement("script");
      loader.defer = true;
      loader.src = tags.plausible.src;
      if (tags.plausible.domain) {
        loader.setAttribute("data-domain", tags.plausible.domain);
      }
      head.appendChild(loader);
    }
  }, []);

  return null;
}

export default AnalyticsTags;
