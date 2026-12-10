"use client";

// The recovery ask (owner request orq_r1mzy6fw1g): a returning visitor who left a
// checkout unfinished sees one quiet banner naming the plan they left, and only
// their own click resumes it. One ask per abandoned checkout, nothing invented:
// the resume link is the plan's own checkout, the price the contract's.

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/events";
import { abandonedCheckoutToRecover, installAbandonedCheckoutWatch, markRecoveryDone, RECOVERY_PLAN_PRICE } from "@/lib/recovery";

const planName = (plan: string) => (plan === "plus" ? "Plus" : plan === "studio" ? "Studio" : plan);

export default function RecoveryBanner() {
  const [abandoned, setAbandoned] = useState<{ plan: string; offer: string; moment: string } | null>(null);
  const counted = useRef(false);

  useEffect(() => {
    const stopWatch = installAbandonedCheckoutWatch();
    setAbandoned(abandonedCheckoutToRecover());
    return stopWatch;
  }, []);

  if (!abandoned) return null;
  const plan = abandoned.plan;
  const price = RECOVERY_PLAN_PRICE[plan];
  const resumeHref = `/api/pay/checkout?plan=${plan}`;
  const name = planName(plan);

  const done = () => {
    markRecoveryDone(plan);
    setAbandoned(null);
  };

  const show = () => {
    if (counted.current) return;
    counted.current = true;
    track("recovery_shown", { plan, offer: abandoned.offer || undefined, moment: abandoned.moment || undefined });
  };

  return (
    <aside className="recovery-banner" role="region" aria-label="Unfinished checkout" ref={show}>
      <p>
        Last visit you started a {name} checkout and did not finish it. Pick it back up
        {price ? ` — ${name} is ${price}` : ""}? Only the plan name was saved, nothing about you.
      </p>
      <div className="recovery-actions">
        <a
          className="btn-primary"
          href={resumeHref}
          data-shipsite-cta=""
          data-shipsite-checkout=""
          data-shipsite-moment="return"
          data-shipsite-offer={abandoned.offer || undefined}
          data-product={plan}
          onClick={() => {
            track("recovery_accepted", { plan, offer: abandoned.offer || undefined, moment: "return" });
            markRecoveryDone(plan);
            setAbandoned(null);
          }}
        >
          Resume {name} checkout
        </a>
        <button type="button" className="btn-secondary" onClick={() => { track("recovery_declined", { plan }); done(); }}>
          No thanks
        </button>
      </div>
    </aside>
  );
}
