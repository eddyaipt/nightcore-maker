"use client";

import { useEffect } from "react";
import { track } from "@/lib/events";

/**
 * Reports the buy and export steps the platform kit does not cover: a click
 * on any checkout link (data-shipsite-checkout) is one "checkout" event and
 * a click on any export/download control (data-shipsite-export) is one
 * "export" event, to /api/_site/events, so the paid funnel keeps the export
 * and buy steps beside checkout_started and the paywall events.
 */
export default function FunnelEvents() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest) return;
      const checkout = target.closest("[data-shipsite-checkout]") as HTMLElement | null;
      if (checkout) {
        track("checkout", { plan: checkout.getAttribute("data-product") ?? "" });
        return;
      }
      const exported = target.closest("[data-shipsite-export]") as HTMLElement | null;
      if (exported) {
        track("export", { format: exported.getAttribute("data-shipsite-export") ?? "" });
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
