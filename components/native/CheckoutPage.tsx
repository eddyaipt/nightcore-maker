import checkout from "@/content/checkout.json"
import { PageSections, type Section } from "./PageSections";;

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { salesOpen } from "@/lib/launch-state";
import { money, monthlyEquivalent, TIERS } from "@/lib/plans";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { BuyCta, CheckoutFunnel } from "./CheckoutFunnel";

type CheckoutCopy = { h1: string; description?: string; heroText?: string };

const copy = checkout as unknown as CheckoutCopy;

const checkoutSections =
  (checkout as unknown as { sections?: Section[] }).sections ?? [];

export function CheckoutPage() {
  const ui = uiStringsFor("en");

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/checkout/" />
      <CheckoutFunnel />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={copy.h1} lede={copy.description ?? copy.heroText} />
          <div className="page-body">
            <PageSections sections={checkoutSections} />
          </div>
          <div className="checkout">
            {TIERS.map((tier) => (
              <section className="checkout__row" key={tier.id}>
                <div className="checkout__facts">
                  <h2 className="checkout__name">{tier.name}</h2>
                  <p className="checkout__prices">
                    <span className="checkout__price">
                      {money(tier.monthly)}
                      <span className="checkout__per">{ui.perMonth}</span>
                    </span>
                    <span className="checkout__alt">
                      or {money(monthlyEquivalent(tier))}
                      {ui.perMonth} billed {money(tier.yearly)} yearly
                    </span>
                  </p>
                </div>
                <div className="checkout__actions">
                  <BuyCta tier={tier} interval="monthly" ui={ui} />
                </div>
              </section>
            ))}
            {/* While checkout is shut the page says so; once it is open the
                buttons above are the whole story and no notice claims otherwise. */}
            {salesOpen ? null : <p className="checkout__note">{ui.checkoutUnavailable}</p>}
          </div>
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
