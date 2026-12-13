"use client";

// Post-purchase welcome (experiment exp_post_purchase_welcome_20261213,
// conversion review step paid_kept, metric first_paid_rate). Shown once, only
// when a buyer returns from checkout (/checkout/?state=success&plan=… or
// ?confirmed=<plan>) signed in with a non-free plan: one card near the tool,
// dismissable, dismissed/shown state kept in sessionStorage for the session.

import { useEffect, useState } from "react";
import { useAccount } from "@/components/AccountArea";

const EXPERIMENT = "exp_post_purchase_welcome_20261213";
const KEY_SHOWN = "ppw_shown_" + EXPERIMENT;
const KEY_DISMISSED = "ppw_dismissed_" + EXPERIMENT;

function sessionFlag(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
function setSessionFlag(key: string): void {
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
    /* private mode: the banner just may reappear on the next load */
  }
}

function planDisplayName(planId: string): string {
  return planId.charAt(0).toUpperCase() + planId.slice(1);
}

function cameFromCheckout(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("state") === "success" || params.has("confirmed");
}

export function PostPurchaseWelcome() {
  const account = useAccount();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (account.status !== "signed-in" || account.plan === "free") return;
    if (!cameFromCheckout()) return;
    if (sessionFlag(KEY_DISMISSED) || sessionFlag(KEY_SHOWN)) return;
    setVisible(true);
    setSessionFlag(KEY_SHOWN);
  }, [account.status, account.status === "signed-in" ? account.plan : ""]);

  if (!visible || account.status !== "signed-in" || account.plan === "free") return null;

  const plan = planDisplayName(account.plan);

  function dismiss(): void {
    setVisible(false);
    setSessionFlag(KEY_DISMISSED);
  }

  function goToTool(): void {
    dismiss();
    const tool = document.getElementById("nightcore-tool");
    if (tool) {
      tool.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => {
        (document.querySelector('#nightcore-tool [data-tool-chooser]') as HTMLButtonElement | null)?.focus();
      }, 450);
    } else {
      window.location.assign("/#nightcore-tool");
    }
  }

  return (
    <div
      className="ppw-banner"
      role="status"
      data-experiment={EXPERIMENT}
      data-variant="welcome-card"
    >
      <p className="ppw-copy">
        <strong>Your {plan} plan is active</strong> — make your first nightcore now.
      </p>
      <button
        type="button"
        className="btn-primary ppw-cta"
        data-shipsite-cta=""
        data-shipsite-moment="paid"
        data-shipsite-offer={account.plan}
        onClick={goToTool}
      >
        Make my first nightcore
      </button>
      <button
        type="button"
        className="ppw-dismiss"
        aria-label="Dismiss welcome message"
        onClick={dismiss}
      >
        ×
      </button>
    </div>
  );
}
