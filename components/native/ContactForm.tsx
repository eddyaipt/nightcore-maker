"use client";

import { useState } from "react";

import type { UiStrings } from "@/lib/ui-strings";

type Status = { kind: "idle" | "sending" | "ok" | "error"; message: string };

export function ContactForm({ ui }: { ui: UiStrings }) {
  const [status, setStatus] = useState<Status>({ kind: "idle", message: "" });

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    const name = String(data.get("name") ?? "").trim();

    if (!email.includes("@")) {
      setStatus({ kind: "error", message: ui.contactEmailInvalid });
      return;
    }
    if (!message) {
      setStatus({ kind: "error", message: ui.contactMessageMissing });
      return;
    }
    setStatus({ kind: "sending", message: ui.contactSending });
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, message, name }),
      });
      if (!response.ok) {
        setStatus({ kind: "error", message: ui.contactFailed });
        return;
      }
      form.reset();
      setStatus({ kind: "ok", message: ui.contactSuccess });
    } catch {
      setStatus({ kind: "error", message: ui.contactFailed });
    }
  }

  const busy = status.kind === "sending";

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={handleSubmit} noValidate>
      <div className="form-row">
        <label className="field__label" htmlFor="contact-email">
          {ui.emailLabel}
        </label>
        <input className="field__input" id="contact-email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="form-row">
        <label className="field__label" htmlFor="contact-message">
          {ui.messageLabel}
        </label>
        <textarea className="field__input field__input--area" id="contact-message" name="message" rows={6} required />
      </div>
      <button className="btn btn--primary" type="submit" aria-disabled={busy} disabled={busy}>
        {busy ? ui.contactSending : ui.contactSend}
      </button>
      <p className="status-line" data-shipsite-status role="status" aria-live="polite" data-tone={status.kind === "error" ? "error" : undefined}>
        {status.message}
      </p>
    </form>
  );
}
