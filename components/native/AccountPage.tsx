import account from "@/content/account.json";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { AccountPanel } from "./AccountPanel";
import { PageHead } from "./PageHead";
import { CheckoutFunnel } from "./CheckoutFunnel";
import { PageSections, type Section } from "./PageSections";

type AccountCopy = { h1: string; description?: string; heroText?: string };

const copy = account as unknown as AccountCopy;
const sections = (account as unknown as { sections?: Section[] }).sections ?? [];

export function AccountPage() {
  const ui = uiStringsFor("en");

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/account/" />
      <CheckoutFunnel />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={copy.h1} lede={copy.description ?? copy.heroText} />
          <AccountPanel ui={ui} />
          <div className="page-body">
            <PageSections sections={sections} />
          </div>
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
