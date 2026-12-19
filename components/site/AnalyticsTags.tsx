"use client";

// The site's analytics tags, from lib/site-config.json "analyticsTags" — the
// only place an id lives, so an owner-side id change needs no code change.
// The tags load on the production build only, never on a preview, and the
// component renders nothing: the effect appends each vendor's loader to the
// document head when its key is present in the config.
import { useEffect } from "react";
import { siteConfig } from "../../lib/site-config";
import SiteEvents from "../SiteEvents";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

function addScript(src: string, attrs?: Record<string, string>) {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  if (attrs) {
    for (const [name, value] of Object.entries(attrs)) {
      script.setAttribute(name, value);
    }
  }
  document.head.appendChild(script);
}

export default function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags as AnalyticsTags | undefined;
    if (!tags) return;

    // Google Analytics 4 (gtag.js).
    if (typeof tags.ga4 === "string" && tags.ga4) {
      const w = window as unknown as {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag() {
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      addScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    // Microsoft Clarity.
    if (typeof tags.clarity === "string" && tags.clarity) {
      const w = window as unknown as {
        clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
      };
      w.clarity =
        w.clarity ||
        function clarity(...args: unknown[]) {
          (w.clarity!.q = w.clarity!.q || []).push(args);
        };
      addScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    // Google Tag Manager.
    if (typeof tags.gtm === "string" && tags.gtm) {
      const w = window as unknown as { dataLayer?: Record<string, unknown>[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    // Cloudflare Web Analytics.
    if (typeof tags.cloudflare === "string" && tags.cloudflare) {
      addScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    // Plausible.
    if (
      tags.plausible &&
      typeof tags.plausible.src === "string" &&
      tags.plausible.src &&
      typeof tags.plausible.domain === "string" &&
      tags.plausible.domain
    ) {
      addScript(tags.plausible.src, { "data-domain": tags.plausible.domain });
    }
  }, []);

  // The kit's one watcher (page_view, the funnel delegate, tool steps,
  // export, consent/DNT/GPC gating and probe marking) on every page:
  // AnalyticsTags is mounted by the shared layout, so mounting it here covers
  // the site without a second helper.
  return <SiteEvents />;
}
