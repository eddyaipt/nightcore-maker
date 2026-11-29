"use client";

import { useState } from "react";

import { salesOpen } from "@/lib/launch-state";
import type { UiStrings } from "@/lib/ui-strings";
import {
  TIERS,
  checkoutHref,
  money,
  monthlyEquivalent,
  stripPriceClause,
  type Billing,
} from "@/lib/plans";

import { RichText } from "./RichText";

export type PlanCopy = { title?: string; body?: string };

const VIEWS: Billing[] = ["monthly", "yearly"];

/** The approved copy names the plans in order: Free, Plus, Plus yearly, Studio, Studio yearly. */
function copiesFor(items: PlanCopy[], name: string): PlanCopy[] {
  const found = items.filter((item) => (item.title ?? "").startsWith(name));
  return found.length ? found : [items[0] ?? {}];
}

export function PricingTables({ ui, items }: { ui: UiStrings; items: PlanCopy[] }) {
  const [billing, setBilling] = useState<Billing>("monthly");
  const free = copiesFor(items, ui.freePlan)[0] ?? {};

  return (
    <div className="pricing">
      <div className="billing-toggle" role="group" aria-label={ui.monthly + " / " + ui.yearly}>
        {VIEWS.map((view) => (
          <button
            key={view}
            type="button"
            className="billing-toggle__btn"
            aria-pressed={billing === view}
            onClick={() => setBilling(view)}
          >
            {view === "monthly" ? ui.monthly : ui.yearly}
          </button>
        ))}
      </div>
      <p className="pricing__billing-note">
        {billing === "monthly" ? ui.billedMonthly : ui.billingNoteYearly}
      </p>

      <div className="plans">
        <article className="plan plan--free">
          <p className="plan__badge" aria-hidden="true" />
          <h2 className="plan__name">{free.title || ui.freePlan}</h2>
          <p className="plan__price">
            <span className="plan__amount">$0</span>
            <span className="plan__per">{ui.perMonth}</span>
          </p>
          <p className="plan__note">{ui.freeNote}</p>
          <div className="plan__copy">
            <RichText text={stripPriceClause(free.body ?? "")} />
          </div>
          <a className="btn btn--secondary btn--block plan__cta" href="/">
            {ui.makeNightcore}
          </a>
        </article>

        {TIERS.map((tier) => {
          const copies = copiesFor(items, tier.name);
          return (
            <article key={tier.id} className={tier.popular ? "plan plan--popular" : "plan"}>
              <p className="plan__badge">{tier.popular ? ui.mostPopular : ""}</p>
              <h2 className="plan__name">{tier.name}</h2>
              {VIEWS.map((view, index) => {
                const monthlyView = view === "monthly";
                const amount = monthlyView ? tier.monthly : monthlyEquivalent(tier);
                const copy = copies[index] ?? copies[0] ?? {};
                return (
                  <div className="plan__view" key={view} hidden={billing !== view}>
                    <p className="plan__price">
                      <span className="plan__amount">{money(amount)}</span>
                      <span className="plan__per">{ui.perMonth}</span>
                    </p>
                    <p className="plan__note">
                      {monthlyView ? null : (
                        <>
                          <span>{money(tier.yearly) + ui.perYear}</span>
                          <span className="plan__save">
                            {ui.savePercent} {tier.save}%
                          </span>
                        </>
                      )}
                    </p>
                    <div className="plan__copy">
                      <RichText text={stripPriceClause(copy.body ?? "")} />
                    </div>
                    {salesOpen ? (
                      <a
                        className={
                          tier.popular
                            ? "btn btn--primary btn--block plan__cta"
                            : "btn btn--secondary btn--block plan__cta"
                        }
                        href={checkoutHref(view === "yearly" ? tier.yearlyPlanId : tier.monthlyPlanId)}
                        data-shipsite-checkout=""
                        data-product={view === "yearly" ? tier.yearlyPlanId : tier.monthlyPlanId}
                      >
                        {ui.checkoutCta}
                      </a>
                    ) : (
                      <span className="btn btn--block plan__cta--soon" aria-disabled="true">
                        {ui.comingSoon}
                      </span>
                    )}
                  </div>
                );
              })}
            </article>
          );
        })}
      </div>
    </div>
  );
}
