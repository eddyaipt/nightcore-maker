"use client";

import { useEffect } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { FaqList, RichText, type CopyFaq } from "@/components/site/Sections";
import RecoveryBanner from "@/components/RecoveryBanner";
import { track } from "@/lib/events";
import type { PageProps } from "./types";

type PlanItem = { title?: string; body?: string };

/** /pricing/ — plans side by side, the limits table, then the checkout questions. */
export default function PricingPage({ content, config }: PageProps) {
  const brand = config.brandName;
  const [plans, comparison, faqSection] = content.sections;
  const items = (plans?.items ?? []) as PlanItem[];
  const table = comparison?.table;
  // The pricing page shows prices: report price_view for the paid funnel.
  useEffect(() => {
    track("price_view", { where: "pricing" });
  }, []);
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <RecoveryBanner />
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
                const isPlus = item.title?.startsWith("Plus") ?? false;
                const isStudio = item.title?.startsWith("Studio") ?? false;
                const paid = isPlus || isStudio;
                const planId = isPlus ? "plus" : isStudio ? "studio" : "";
                return (
                  <div className={`plan${isPlus ? " plan-featured" : ""}`} key={`${item.title}-${item.body?.slice(0, 24)}`}>
                    {isPlus ? <p className="plan-flag">Most popular</p> : null}
                    <h3>{item.title}</h3>
                    <RichText text={item.body ?? ""} />
                    {paid ? (
                      <a
                        className="btn-primary plan-btn"
                        href={`/api/pay/checkout?plan=${planId}`}
                        data-shipsite-checkout="true"
                        data-shipsite-cta="true"
                        data-shipsite-moment="page"
                        data-shipsite-offer={planId}
                        data-product={planId}
                      >
                        {isPlus ? "Get Plus — $2.99/month" : "Get Studio — $4.99/month"}
                      </a>
                    ) : (
                      <a className="btn-primary plan-btn" href="/#nightcore-tool">Make a nightcore</a>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="plan-manage">
              Already subscribed? <a href="/api/pay/portal" data-shipsite-billing-portal="true">Manage or cancel your plan in the billing portal</a>.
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
          <a className="btn-primary cta" href="/#nightcore-tool">Make my nightcore</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
