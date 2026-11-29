"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import type { UiStrings } from "@/lib/ui-strings";

type Setup = { id: string; name: string; rate: number; semitones: number; treble: boolean };
type Plan = { id: string; name: string; entitlements?: string[] };

/**
 * The account instrument: the plan the visitor is on, what that plan allows,
 * the setups saved on their account with a delete path, and the two controls
 * that change it (another plan, or the end of renewal). A visitor who is not
 * signed in sees the way in and the same controls, worded for them.
 */
export function AccountPanel({ ui }: { ui: UiStrings }) {
  const [status, setStatus] = useState<"loading" | "guest" | "in" | "error">("loading");
  const [email, setEmail] = useState<string | null>(null);
  const [planId, setPlanId] = useState("free");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [setupLimit, setSetupLimit] = useState(0);
  const [setups, setSetups] = useState<Setup[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [noteTone, setNoteTone] = useState<"note" | "error">("note");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      let me: any = null;
      let planData: any = null;
      try {
        const [meRes, planRes] = await Promise.all([
          fetch("/api/auth/me", { headers: { accept: "application/json" }, credentials: "same-origin" }),
          fetch("/api/pay/plan", { headers: { accept: "application/json" }, credentials: "same-origin" }),
        ]);
        me = meRes.ok ? await meRes.json() : null;
        planData = planRes.ok ? await planRes.json() : null;
      } catch {
        if (live) setStatus("error");
        return;
      }
      if (!live) return;
      if (planData && Array.isArray(planData.plans)) setPlans(planData.plans as Plan[]);
      if (me && me.account) {
        setStatus("in");
        setEmail(typeof me.account.email === "string" ? me.account.email : null);
        setPlanId(typeof me.account.plan === "string" ? me.account.plan : "free");
        const limit = Number(me.account?.limits?.setups ?? 0);
        setSetupLimit(Number.isFinite(limit) ? limit : 0);
        if (limit > 0) {
          try {
            const setupRes = await fetch("/api/setups", {
              headers: { accept: "application/json" },
              credentials: "same-origin",
            });
            const setupData = setupRes.ok ? await setupRes.json() : null;
            if (live && setupData && Array.isArray(setupData.setups)) setSetups(setupData.setups as Setup[]);
          } catch {
            /* the plan still shows; the list stays empty */
          }
        }
        return;
      }
      setStatus("guest");
    })();
    return () => {
      live = false;
    };
  }, []);

  const removeSetup = useCallback(
    async (id: string) => {
      setBusyId(id);
      setNote(null);
      try {
        const response = await fetch(`/api/setups/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { accept: "application/json" },
          credentials: "same-origin",
        });
        if (!response.ok) throw new Error("delete_failed");
        setSetups((previous) => previous.filter((entry) => entry.id !== id));
        setNoteTone("note");
        setNote(ui.setupDeleted);
      } catch {
        setNoteTone("error");
        setNote(ui.setupDeleteFailed);
      } finally {
        setBusyId(null);
      }
    },
    [ui.setupDeleteFailed, ui.setupDeleted],
  );

  const plan = plans.find((entry) => entry.id === planId) || null;
  const planName = plan?.name || (planId === "free" ? "Free" : planId);
  const batch = planId === "studio" ? 20 : 1;
  const includes =
    plan && Array.isArray(plan.entitlements) && plan.entitlements.length
      ? plan.entitlements.slice(0, 3).join(" · ")
      : "One song at a time in the browser, no account needed.";

  return (
    <div className="panel" data-account-panel>
      <div className="account-grid">
        <div className="account-card">
          <span className="account-card__label">{ui.planLabel}</span>
          <span className="account-card__value" data-account-plan>
            {status === "loading" ? ui.accountLoading : status === "in" ? planName : "Free"}
          </span>
          <p className="account-card__note">
            {status === "in"
              ? `${includes}. Up to ${batch} ${batch === 1 ? "song" : "songs"} in one batch.`
              : ui.signInForSetups}
          </p>
          <p className="account-card__note">
            {status === "in"
              ? `${setups.length} of ${setupLimit} saved ${setupLimit === 1 ? "setup" : "setups"} used${email ? ` · ${email}` : ""}.`
              : ui.accountsSoon}
          </p>
          <div className="account-card__actions">
            {status === "in" ? (
              <>
                <Link prefetch={false} className="btn btn--secondary" href="/pricing/">
                  Change plan
                </Link>
                <a className="btn btn--secondary" href="/api/pay/portal">
                  Manage or cancel
                </a>
              </>
            ) : (
              <>
                <Link prefetch={false} className="btn btn--secondary" href="/login/">
                  {ui.signIn}
                </Link>
                <Link prefetch={false} className="btn btn--secondary" href="/pricing/">
                  Change plan
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="account-card">
          <span className="account-card__label">{ui.setupsTitle}</span>
          {status === "loading" ? (
            <p className="account-card__note">{ui.accountLoading}</p>
          ) : status === "error" ? (
            <p className="account-card__note">{ui.setupDeleteFailed}</p>
          ) : setups.length === 0 ? (
            <p className="account-card__note">
              {status === "in" ? ui.setupsEmpty : ui.accountSignInFirst}
            </p>
          ) : (
            <ul className="account-list" data-account-setups>
              {setups.map((setup) => (
                <li key={setup.id} className="account-list__row">
                  <span className="account-list__name">{setup.name}</span>
                  <span className="account-list__meta">
                    {setup.rate.toFixed(2)}× · {setup.semitones >= 0 ? "+" : ""}
                    {setup.semitones.toFixed(1)} st
                    {setup.treble ? " · treble" : ""}
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    data-setup-delete={setup.id}
                    onClick={() => void removeSetup(setup.id)}
                    disabled={busyId === setup.id}
                  >
                    {busyId === setup.id ? "Deleting…" : ui.deleteSetup}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {note ? (
        <p className={`status-line status-line--${noteTone}`} role="status">
          {note}
        </p>
      ) : null}
    </div>
  );
}
