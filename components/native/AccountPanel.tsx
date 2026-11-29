import Link from "next/link";

import type { UiStrings } from "@/lib/ui-strings";

/**
 * The account page while the site launches free first: accounts are not open
 * yet, so the panel says what a plan will add and sends the visitor to the
 * tool. The tool needs no account and keeps its work on the visitor's device.
 */
export function AccountPanel({ ui }: { ui: UiStrings }) {
  return (
    <div className="panel">
      <p className="panel__title">{ui.account}</p>
      <p className="panel__note">{ui.accountsSoon}</p>
      <div className="panel__actions">
        <Link className="btn btn--primary" href="/#tool">
          {ui.makeNightcore}
        </Link>
        <Link prefetch={false} className="btn btn--secondary" href="/pricing/">
          {ui.upgrade}
        </Link>
      </div>
    </div>
  );
}
