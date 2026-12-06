/** The site's paid plans: what the pricing contract sells, priced per billing period. */
export type Billing = "monthly" | "yearly";

export type Tier = {
  id: "plus" | "studio";
  name: string;
  popular: boolean;
  monthly: number;
  yearly: number;
  save: number;
  monthlyPlanId: string;
  yearlyPlanId: string;
};

/**
 * The approved pricing contract's ladder (pricing.md monetization/1.2): Free
 * $0, Plus $6.99/month or $69/year, Studio $12.99/month or $129/year. Both
 * yearly prices work out to about 17% off their monthly plan. Nothing is on
 * sale yet (lib/launch-state salesOpen), so the cards carry prices and an
 * honest "nothing is chargeable today" note, never a checkout action.
 */
export const TIERS: Tier[] = [
  {
    id: "plus",
    name: "Plus",
    popular: true,
    monthly: 6.99,
    yearly: 69,
    save: 17,
    monthlyPlanId: "plus",
    yearlyPlanId: "plus-annual",
  },
  {
    id: "studio",
    name: "Studio",
    popular: false,
    monthly: 12.99,
    yearly: 129,
    save: 17,
    monthlyPlanId: "studio",
    yearlyPlanId: "studio-annual",
  },
];


/**
 * The per-tier limits the pricing contract sets (pricing.md, tiers[].limits):
 * the free lane's caps and what Plus raises them to. Every limit the
 * site mentions is read from here, so the tool and the plan cannot drift.
 */
export type PlanLimits = {
  /** Songs a visitor may render in one calendar month. */
  songsPerMonth: number;
  /** Songs one batch may hold. */
  songsPerBatch: number;
  /** Longest input file, in minutes. */
  maxFileMinutes: number;
  /** Saved setups kept at once. */
  savedSetups: number;
};

export type PlanId = "free" | "plus" | "studio";

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  // Rendering runs in the visitor's browser for free and is not metered; the
  // one difference a plan enforces is saved setups (backend/api.mjs TIER_LIMITS).
  free: { songsPerMonth: Infinity, songsPerBatch: 1, maxFileMinutes: Infinity, savedSetups: 0 },
  plus: { songsPerMonth: Infinity, songsPerBatch: 1, maxFileMinutes: Infinity, savedSetups: 20 },
  studio: { songsPerMonth: Infinity, songsPerBatch: 20, maxFileMinutes: Infinity, savedSetups: 100 },
};

/** The limit a note talks about. */
export type PlanLimitKey = keyof PlanLimits;

/** The paid plans that raise `key` above `value`, in plan order — note text reads this. */
export function plansAbove(
  key: PlanLimitKey,
  value: number,
): Array<{ id: Tier["id"]; name: string; value: number }> {
  return TIERS.map((tier) => ({
    id: tier.id,
    name: tier.name,
    value: PLAN_LIMITS[tier.id][key],
  })).filter((entry) => entry.value > value);
}

/** The monthly figure a yearly plan works out to: price / 12, to the cent. */
export function monthlyEquivalent(tier: Tier): number {
  return Math.round((tier.yearly / 12) * 100) / 100;
}

export function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

/**
 * Approved plan copy names the price inside its sentence. The price is set as
 * the card's own figure, so the sentence loses that clause and keeps the rest
 * word for word.
 */
export function stripPriceClause(body: string): string {
  return body
    .split(/(?<=\.)\s+/)
    .filter((sentence) => !sentence.includes("$"))
    .join(" ")
    .trim();
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** 2026-11-29T13:28:10.202Z -> "29 November 2026", the same on server and client. */
export function formatDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return "";
  const day = Number(match[3]);
  const month = MONTHS[Number(match[2]) - 1] ?? "";
  return `${day} ${month} ${match[1]}`;
}
