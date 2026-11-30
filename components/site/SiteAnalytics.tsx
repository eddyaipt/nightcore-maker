"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { trackPageView } from "@/lib/events";

/**
 * Reports each page view to the site's own event route, marking the tab's
 * first view as the entrance. It renders nothing: the record lives in the
 * Worker's D1 table, and `window.__shipsiteEvents` keeps what this visit sent.
 */
export function SiteAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    trackPageView();
  }, [pathname]);

  return null;
}

export default SiteAnalytics;
