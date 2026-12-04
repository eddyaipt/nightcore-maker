"use client";

import { useEffect, useRef } from "react";

import {
  checkoutCompleted,
  checkoutStarted,
  ctaClicked,
  currentVisitId,
  type CheckoutInterval,
} from "@/lib/events";
import { salesOpen } from "@/lib/launch-state";
import { TIERS, type Tier } from "@/lib/plans";
import type { UiStrings } from "@/lib/ui-strings";

/**
 * The buy action and the payment return, the two ends of the checkout funnel.
 * Both report through the one handler in lib/events, so the funnel starts
 * filling the day the owner opens checkout — nothing is reported before a
 * purchase can happen, and a completion needs the provider's own session id.
 */

const CONFIRMED_STATES = new Set(["success", "complete", "completed", "paid"]);

export function planIdFor(tier: Tier, interval: CheckoutInterval): string {
  return interval === "yearly" ? `${tier.id}-annual` : tier.id;
}

export function BuyCta({
  tier,
  interval = "monthly",
  ui,
}: {
  tier: Tier;
  interval?: CheckoutInterval;
  ui: UiStrings;
}) {
  if (!salesOpen) {
    return (
      <span className="btn btn--block plan__cta--soon" aria-disabled="true">
        {ui.comingSoon}
      </span>
    );
  }

  const where = `pricing:${planIdFor(tier, interval)}`;
  return (
    <a
      className="btn btn--block plan__cta"
      href={`/api/pay/checkout?plan=${encodeURIComponent(planIdFor(tier, interval))}&sid=${encodeURIComponent(currentVisitId())}`}
      data-pay-cta={tier.id}
      onClick={() => {
        ctaClicked(tier.id, interval, where);
        checkoutStarted(tier.id, interval);
      }}
    >
      {ui.checkoutCta}
    </a>
  );
}

/** Mounted wherever the payment return lands; reports the finished purchase once. */
export function CheckoutFunnel() {
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    /* Nothing is bought while checkout is shut, so a hand-typed return URL
       reports no purchase: the sell opens the day BuyCta starts leading there. */
    if (!salesOpen) return;
    const params = new URLSearchParams(window.location.search);
    const state = (params.get("state") ?? "").toLowerCase();
    const session = params.get("session_id") ?? "";
    if (!session || !CONFIRMED_STATES.has(state)) return;
    const plan = params.get("plan") ?? "";
    const tier = TIERS.find((entry) => planIdFor(entry, "monthly") === plan || planIdFor(entry, "yearly") === plan);
    const interval: CheckoutInterval = plan.endsWith("-annual") ? "yearly" : "monthly";
    done.current = true;
    checkoutCompleted(tier ? tier.id : plan, interval);
  }, []);

  return null;
}
