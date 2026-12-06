"use client";

import { useEffect, useState } from "react";

type PlanInfo = { id: string; name: string; priceMonthly?: number | null; amount?: number | null; interval?: string };

/** The checkout surface: reads ?plan=, lists the monthly plans, and hands the visitor to hosted checkout. */
export function CheckoutPanel({ labels }: { labels?: Partial<Record<"heading" | "terms" | "pending" | "unavailable", string>> }) {
  const [plans, setPlans] = useState<PlanInfo[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("plan");
    if (wanted) setSelected(wanted);
    fetch("/api/pay/plans")
      .then((response) => response.json())
      .then((body: { plans?: PlanInfo[] }) => {
        const list = body.plans ?? [];
        setPlans(list);
        if (!wanted && list.length) setSelected(list[0].id);
      })
      .catch(() => {
        setPlans([]);
        setError(labels?.unavailable ?? "Plans could not be loaded right now.");
      });
  }, [labels]);

  function pay(event: React.MouseEvent<HTMLAnchorElement>) {
    setPending(true);
    // The browser leaves for hosted checkout; if it comes back, clear the wait.
    window.setTimeout(() => setPending(false), 4000);
  }

  return (
    <div className="checkout-panel">
      <h2 id="plans">{labels?.heading ?? "Choose a plan"}</h2>
      {plans === null ? (
        <p className="hint" role="status">Loading plans…</p>
      ) : plans.length === 0 ? (
        <p className="hint" role="status">{error || "Plans are not open for sale right now. The tool on the home page stays free."}</p>
      ) : (
        <div className="plans">
          {plans.map((plan) => (
            <div className={`plan${plan.id === selected ? " plan-featured" : ""}`} key={plan.id}>
              <h3>{plan.name}</h3>
              <p className="plan-price">
                ${typeof plan.priceMonthly === "number" ? plan.priceMonthly.toFixed(2) : plan.amount ?? "—"}
                {plan.interval === "month" || !plan.interval ? " a month" : ` per ${plan.interval}`}
              </p>
              <a
                className="btn-primary plan-btn"
                href={`/api/pay/checkout?plan=${plan.id}`}
                data-shipsite-checkout
                data-product={plan.id}
                aria-busy={pending}
                onClick={pay}
              >
                {pending ? labels?.pending ?? "Opening checkout…" : `Pay for ${plan.name}`}
              </a>
            </div>
          ))}
        </div>
      )}
      <p className="hint">{labels?.terms ?? "You come back to this site when payment finishes."}</p>
    </div>
  );
}
