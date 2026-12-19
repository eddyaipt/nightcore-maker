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
        const plan = checkout.getAttribute("data-product") ?? "";
        track("checkout", { plan });
        track("click", { target: plan ? `checkout_${plan}` : "checkout" });
        if (!checkout.hasAttribute("data-shipsite-cta")) {
          track("cta_click", { offer_id: plan, moment: "page" });
        }
        return;
      }
      const exported = target.closest("[data-shipsite-export]") as HTMLElement | null;
      if (exported) {
        const format = exported.getAttribute("data-shipsite-export") ?? "";
        track("export", { format });
        track("click", { target: format ? `export_${format}` : "export" });
        return;
      }
      const action = target.closest("button[data-tool-action], button[data-shipsite-example], a.cta, a.btn-primary, [data-shipsite-cta]") as HTMLElement | null;
      if (action) {
        const label =
          action.getAttribute("data-tool-action") ||
          (action.hasAttribute("data-shipsite-example") ? "example" : "") ||
          action.getAttribute("data-shipsite-offer") ||
          action.getAttribute("href")?.slice(0, 40) ||
          "cta";
        track("click", { target: label });
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
