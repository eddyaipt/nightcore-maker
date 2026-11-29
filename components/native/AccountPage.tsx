import Link from "next/link";

import account from "@/content/account.json";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { PageSections, type Section } from "./PageSections";

type AccountCopy = { h1: string; description?: string; heroText?: string };

const copy = account as unknown as AccountCopy;
const sections =
  (account as unknown as { sections?: Section[] }).sections ?? [];

export function AccountPage() {
  const ui = uiStringsFor("en");

  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/account/" />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={copy.h1} lede={copy.description ?? copy.heroText} />
          <div className="panel">
            <p className="panel__note">{ui.accountsSoon}</p>
            <Link prefetch={false} className="btn btn--secondary" href="/#tool">
              {ui.makeNightcore}
            </Link>
          </div>
          <div className="page-body">
            <PageSections sections={sections} />
          </div>
        </div>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
