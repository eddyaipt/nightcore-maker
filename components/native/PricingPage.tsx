"use client";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { usePaymentsReady } from "@/components/Paywall";
import { FaqList, RichText, type CopyFaq } from "@/components/site/Sections";
import type { PageProps } from "./types";

type PlanItem = { title?: string; body?: string };

/** /pricing/ — plans side by side, the limits table, then the checkout questions. */
export default function PricingPage({ content, config }: PageProps) {
  const brand = config.brandName;
  const paymentsReady = usePaymentsReady();
  const [plans, comparison, faqSection] = content.sections;
  const items = (plans?.items ?? []) as PlanItem[];
  const table = comparison?.table;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1>{content.h1}</h1>
          <div className="lede"><RichText text={content.heroText ?? ""} /></div>
        </section>

        {plans ? (
          <section className="sec" id="plans">
            <div className="prose">
              <h2>{plans.title}</h2>
              <RichText text={plans.body ?? ""} />
            </div>
            <div className="plans">
              {items.map((item) => {
                const isPlus = item.title === "Plus";
                const isStudio = item.title === "Studio";
                const paid = isPlus || isStudio;
                return (
                  <div className={`plan${isPlus ? " plan-featured" : ""}`} key={`${item.title}-${item.body?.slice(0, 24)}`}>
                    {isPlus ? <p className="plan-flag">Most popular</p> : null}
                    <h3>{item.title}</h3>
                    <RichText text={item.body ?? ""} />
                    {paid ? (
                      paymentsReady ? (
                        <a
                          className="btn-primary plan-btn"
                          href={isPlus ? "/api/pay/checkout?plan=plus" : "/api/pay/checkout?plan=studio"}
                          data-shipsite-checkout
                          data-product={isPlus ? "plus" : "studio"}
                        >
                          Get {item.title}
                        </a>
                      ) : (
                        <a
                          className="btn-primary plan-btn"
                          href="/checkout/"
                          data-product={isPlus ? "plus" : "studio"}
                        >
                          Get {item.title} — coming soon
                        </a>
                      )
                    ) : (
                      <a className="btn-primary plan-btn" href="/#tool">Make a nightcore</a>
                    )}
                  </div>
                );
              })}
            </div>
            {items.some((item) => item.title === "Plus" || item.title === "Studio") ? (
              <p className="plan-soon">Payments run on Waffo in the browser — checkout opens in a new tab and comes
              straight back here.</p>
            ) : null}
            <p className="plan-manage">
              Already on a paid plan?{" "}
              <a href="/api/pay/portal" data-shipsite-billing-portal>Manage or cancel your plan</a> — the same
              place ends the next renewal.
            </p>
          </section>
        ) : null}

        {comparison?.table ? (
          <section className="sec" id="comparison">
            <div className="prose">
              <h2>{comparison.title}</h2>
              <RichText text={comparison.body ?? ""} />
            </div>
            <div className="table-box">
              <table>
                <caption>{comparison.table.caption}</caption>
                <thead>
                  <tr>
                    {comparison.table.columns.map((column) => (
                      <th key={column} scope="col">{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.table.rows.map((row) => (
                    <tr key={row.cells[0]}>
                      {row.cells.map((cell, index) =>
                        index === 0 ? (
                          <th key={index} scope="row">{cell}</th>
                        ) : (
                          <td key={index}>{cell}</td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {comparison.table.lastCheckedAt ? (
                <p className="updated">
                  Checked <time dateTime={String(comparison.table.lastCheckedAt).slice(0, 10)}>{String(comparison.table.lastCheckedAt).slice(0, 10)}</time>
                </p>
              ) : null}
            </div>
          </section>
        ) : null}

        {faqSection ? (
          <section className="sec" id={faqSection.id}>
            <div className="prose">
              <h2>{faqSection.title}</h2>
              <RichText text={faqSection.body ?? ""} />
            </div>
            <FaqList faq={(content.faq ?? []) as CopyFaq[]} />
          </section>
        ) : null}

        <section className="closing">
          <p className="lede">The tool itself stays free — start with a song you already have.</p>
          <a className="btn-primary cta" href="/#tool">Make my nightcore</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
