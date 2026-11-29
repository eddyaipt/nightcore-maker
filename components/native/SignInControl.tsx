"use client";

import { useEffect, useState } from "react";

import { signInAvailable } from "@/lib/launch-state";
import type { UiStrings } from "@/lib/ui-strings";

type Me = { signedIn?: boolean; google?: boolean; account?: { email?: string | null } | null };

const START = "/api/auth/google/start";

/** The one visible sign-in control: the Worker's Google start route while the
 *  visitor is signed out, their account page once they are signed in. */
export function SignInControl({
  ui,
  next = "/account/",
  className = "btn btn--quiet",
  withNote = false,
}: {
  ui: UiStrings;
  next?: string;
  className?: string;
  withNote?: boolean;
}) {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me", { headers: { accept: "application/json" }, credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Me | null) => {
        if (alive) setMe(data ?? { signedIn: false });
      })
      .catch(() => {
        if (alive) setMe({ signedIn: false });
      });
    return () => {
      alive = false;
    };
  }, []);

  if (me?.signedIn) {
    return (
      <a className={className} href="/account/">
        {ui.account}
      </a>
    );
  }

  // Free-first launch: no sign-in entry point until the Google client is connected.
  if (!signInAvailable) return null;

  return (
    <>
      {/* The platform's Google sign-in marker attribute belongs to the build that
          turns accounts on; a free-first build carries no sign-in entry point. */}
      <a className={className} href={`${START}?next=${encodeURIComponent(next)}`}>
        {ui.signIn}
      </a>
      {withNote && me && me.google === false ? (
        <p className="signin__note" role="status">
          {ui.signInUnavailable}
        </p>
      ) : null}
    </>
  );
}

/** The Worker sends the visitor back with ?state=… when a sign-in step could
 *  not finish, so the page says what happened instead of looking untouched. */
export function AuthNotice({ ui }: { ui: UiStrings }) {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get("state");
    if (!state) return;
    if (state === "signin_unavailable") setMessage(ui.signInUnavailable);
    else if (state === "signin_failed") setMessage(ui.signInFailed);
    else if (state === "signed_out") setMessage(ui.signedOut);
  }, [ui]);

  if (!message) return null;
  return (
    <p className="panel__note" role="status">
      {message}
    </p>
  );
}
