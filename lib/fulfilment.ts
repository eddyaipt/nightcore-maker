/* Fulfilment ledger — conversion check step 5 (owner request orq_r1odw6wr1n).
   Every promise the pricing contract sells, recorded as one fulfilment item
   with what delivering it costs and the date it was delivered. Costs are the
   site's own: rendering runs on-device in the browser (no server work, no
   per-song cost), the server side is D1 rows in the owner's Cloudflare
   account (setups and usage events), priced at Cloudflare's ~$0.0004 per
   1000-row-month band. Margin is the plan's monthly revenue minus the item's
   monthly cost, so a margin of 0 or more means the plan never sells at a
   loss. Numbers move only when the pricing contract's TIER_LIMITS
   (backend/api.mjs) move with them. */

export type FulfilmentItem = {
  /** The promise exactly as the offer copy states it. */
  promise: string;
  /** The tier(s) that sell it. */
  tiers: Array<"plus" | "studio">;
  /** Estimated monthly cost of delivering this item per subscriber, USD. */
  costUsd: number;
  /** Delivered on, ISO date — the version that first shipped it. */
  targetDate: string;
  /** true once the running site verifiably delivers the item. */
  delivered: boolean;
};

export const FULFILMENT_ITEMS: FulfilmentItem[] = [
  {
    promise: "60 nightcores a month (Plus) · 200 a month (Studio)",
    tiers: ["plus", "studio"],
    costUsd: 0, // rendered on-device; the Worker only counts usage rows
    targetDate: "2026-12-08",
    delivered: true,
  },
  {
    promise: "Songs up to 20 minutes (Plus) · 30 minutes (Studio)",
    tiers: ["plus", "studio"],
    costUsd: 0, // on-device decode and export, no server storage
    targetDate: "2026-12-08",
    delivered: true,
  },
  {
    promise: "20 saved speed-and-pitch setups (Plus) · 100 (Studio)",
    tiers: ["plus", "studio"],
    costUsd: 0.0004, // D1 rows in nightcore_setups
    targetDate: "2026-12-08",
    delivered: true,
  },
  {
    promise: "Light treble lift at export",
    tiers: ["plus", "studio"],
    costUsd: 0, // applied in the browser's export path
    targetDate: "2026-12-08",
    delivered: true,
  },
  {
    promise: "20 songs in one batch (Studio)",
    tiers: ["studio"],
    costUsd: 0, // queued and rendered on-device
    targetDate: "2026-12-08",
    delivered: true,
  },
];

/* Margin check: the cheapest plan pays $2.99/month; the sum of its items'
   costs must stay at or below that, so selling never loses money. */
export const CHEAPEST_PAID_PLAN_USD = 2.99;

export function fulfilmentMargin(planUsd: number): number {
  return planUsd - FULFILMENT_ITEMS.reduce((sum, item) => sum + item.costUsd, 0);
}

export function fulfilmentOk(): boolean {
  return fulfilmentMargin(CHEAPEST_PAID_PLAN_USD) >= 0 && FULFILMENT_ITEMS.every((item) => item.delivered);
}
