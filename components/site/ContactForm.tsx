"use client";

import { useState } from "react";

/** The contact form: posts to the site's own Worker, which stores the message in D1. */
export function ContactForm() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus("");
    try {
      const data = new FormData(form);
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          subject: String(data.get("subject") ?? ""),
          message: String(data.get("message") ?? ""),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { stored?: boolean; error?: string };
      if (response.ok && body.stored) {
        setSent(true);
        setStatus("Your message is in. A reply goes to the email you gave, usually within two working days.");
        form.reset();
      } else {
        setStatus(`Your message was not stored (${body.error ?? `error ${response.status}`}). Try again, or write to the address on this page.`);
      }
    } catch {
      setStatus("Your message was not stored — the connection failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={submit}>
      <label className="field">
        <span>Your email</span>
        <input type="email" name="email" required autoComplete="email" placeholder="you@example.com" />
      </label>
      <label className="field">
        <span>Subject</span>
        <input type="text" name="subject" placeholder="What is this about?" />
      </label>
      <label className="field">
        <span>Message</span>
        <textarea
          name="message"
          required
          rows={7}
          placeholder="A file that would not play, a payment question, or something else — the file type and what you expected help most."
        />
      </label>
      <button className="btn-primary" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Sending…" : "Send the message"}
      </button>
      <p className="status" data-shipsite-status role="status" aria-live="polite">
        {status || (sent ? "" : "We read every message and reply by email.")}
      </p>
    </form>
  );
}
