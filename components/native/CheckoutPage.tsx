import checkout from "@/content/checkout.json"
import { PageSections, type Section } from "./PageSections";;

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { money, monthlyEquivalent, TIERS } from "@/lib/plans";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { BuyCta, CheckoutFunnel } from "./CheckoutFunnel";
import { salesOpen } from "@/lib/launch-state";

type CheckoutCopy = { h1: string; description?: string; heroText?: string };

const copy = checkout as unknown as CheckoutCopy;

const checkoutSections =
  (checkout as unknown as { sections?: Section[] }).sections ?? [];
const checkoutFaq =
  (checkout as unknown as { faq?: { question: string; answer: string }[] })
    .faq ?? [];

function FaqAnswer({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <p className="faq__answer">
      {parts.map((part, i) => {
        const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (m) {
          return (
            <a key={i} href={m[2]}>
              {m[1]}
            </a>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </p>
  );
}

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
          {checkoutFaq.length ? (
            <section className="section" id="checkout-questions">
              <h2 className="section__title">Questions people ask</h2>
              <div className="faq">
                {checkoutFaq.map((entry) => (
                  <details className="faq__item" key={entry.question}>
                    <summary className="faq__summary">{entry.question}</summary>
                    <FaqAnswer text={entry.answer} />
                  </details>
                ))}
              </div>
            </section>
          ) : null}
          <div className="checkout">
            {salesOpen ? (
              TIERS.map((tier) => (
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
            ))
            ) : (
              <p className="checkout__note">{ui.comingSoon}</p>
            )}
            {salesOpen ? null : (
              <p className="checkout__note">{ui.checkoutUnavailable}</p>
            )}
          </div>
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
