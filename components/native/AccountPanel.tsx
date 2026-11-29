"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { UiStrings } from "@/lib/ui-strings";

import { signInAvailable } from "@/lib/launch-state";

import { SignInControl } from "./SignInControl";

type Account = { email?: string | null; name?: string | null };
type Me = { signedIn?: boolean; account?: Account | null; plan?: string; google?: boolean };
type Setup = { id?: string | number; name?: string | null; rate?: number | null; treble?: boolean | null };

function setupRows(payload: unknown): Setup[] {
  if (Array.isArray(payload)) return payload as Setup[];
  if (payload && typeof payload === "object") {
    const bag = payload as { setups?: unknown; items?: unknown };
    if (Array.isArray(bag.setups)) return bag.setups as Setup[];
    if (Array.isArray(bag.items)) return bag.items as Setup[];
  }
  return [];
}

export function AccountPanel({ ui }: { ui: UiStrings }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [setups, setSetups] = useState<Setup[]>([]);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    let data: Me | null = null;
    try {
      const res = await fetch("/api/auth/me", {
        headers: { accept: "application/json" },
        credentials: "same-origin",
      });
      data = res.ok ? ((await res.json()) as Me) : null;
    } catch {
      data = null;
    }
    setMe(data ?? { signedIn: false });
    if (!data?.signedIn) return;
    try {
      const res = await fetch("/api/setups", {
        headers: { accept: "application/json" },
        credentials: "same-origin",
      });
      setSetups(res.ok ? setupRows(await res.json()) : []);
    } catch {
      setSetups([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(id: string) {
    setNote(null);
    try {
      const res = await fetch(`/api/setups/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        setSetups((rows) => rows.filter((row) => String(row.id) !== id));
        setNote(ui.setupDeleted);
      } else {
        setNote(ui.setupDeleteFailed);
      }
    } catch {
      setNote(ui.setupDeleteFailed);
    }
  }

  if (me === undefined) {
    return (
      <div className="panel">
        <p className="panel__note" role="status" aria-live="polite">
          {ui.accountChecking}
        </p>
      </div>
    );
  }

  if (!me?.signedIn) {
    return (
      <div className="panel">
        <p className="panel__title">{ui.notSignedIn}</p>
        <p className="panel__note">{signInAvailable ? ui.signInForSetups : ui.accountsSoon}</p>
        <div className="panel__actions">
          {signInAvailable ? (
            <SignInControl ui={ui} className="btn btn--primary" withNote />
          ) : (
            <Link className="btn btn--primary" href="/#tool">
              {ui.makeNightcore}
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <p className="panel__title">
        {ui.signedInAs} <strong>{me.account?.email ?? me.account?.name ?? ""}</strong>
      </p>
      <p className="panel__note">
        {ui.planLabel} <strong>{me.plan ?? "free"}</strong>
      </p>
      <div className="panel__actions">
        {me.plan && me.plan !== "free" ? (
          <a className="btn btn--secondary" href="/api/pay/portal">
            {ui.manageBilling}
          </a>
        ) : (
          <a className="btn btn--primary" href="/pricing/">
            {ui.upgrade}
          </a>
        )}
      </div>

      <h2 className="panel__subtitle">{ui.savedSetups}</h2>
      {setups.length ? (
        <ul className="setups">
          {setups.map((setup, index) => {
            const id = String(setup.id ?? index);
            const rate = typeof setup.rate === "number" ? `${setup.rate.toFixed(2)}×` : null;
            return (
              <li className="setups__row" key={id}>
                <span className="setups__name">{setup.name || `Setup ${index + 1}`}</span>
                <span className="setups__meta">
                  {[rate, setup.treble ? ui.trebleLift : null].filter(Boolean).join(" · ")}
                </span>
                <button className="btn btn--quiet" type="button" onClick={() => void remove(id)}>
                  {ui.deleteSetup}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="panel__note">{ui.noSetups}</p>
      )}
      {note ? (
        <p className="panel__note" role="status" aria-live="polite">
          {note}
        </p>
      ) : null}
      <p className="panel__note">
        <a href="/api/auth/logout">{ui.signOut}</a>
      </p>
    </div>
  );
}
