import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichInline, RichText } from "@/components/site/Sections";
import type { PageProps } from "./types";
import { PostPurchaseWelcome } from "@/components/PostPurchaseWelcome";

/** /checkout/ — pick a plan, pay on Waffo's hosted checkout. */
export default function CheckoutPage({ content, config }: PageProps) {
  const brand = config.brandName;
  const [plans, limits, trust] = content.sections;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <PostPurchaseWelcome />
        <section className="page-head">
          <h1>{content.h1}</h1>
          <div className="lede">
            <RichText text={content.heroText ?? ""} />
          </div>
        </section>

        <section className="sec" id={plans.id}>
          <div className="prose">
            <h2 id={`${plans.id}-h`}>{plans.title}</h2>
            <p>
              {plans.body} Compare them on the <a href="/pricing/">pricing</a> page.
            </p>
            <ul>
              {plans.items?.map((item) => {
                const price = item.title === "Plus" ? "$2.99/month" : item.title === "Studio" ? "$4.99/month" : "";
                const planId = item.title === "Plus" ? "plus" : item.title === "Studio" ? "studio" : "";
                return (
                  <li key={item.title}>
                    <strong>{item.title}</strong> — <RichInline text={item.body ?? ""} />{" "}
                    {planId ? (
                      <a className="btn-primary plan-btn" href={`/api/pay/checkout?plan=${planId}`} data-shipsite-checkout="true" data-product={planId}>
                        Get {item.title} — {price}
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="plan-manage">
              Already subscribed? <a href="/api/pay/portal" data-shipsite-billing-portal="true">Manage or cancel your plan in the billing portal</a>.
            </p>
          </div>
        </section>

        {limits ? (
          <section className="sec" id={limits.id}>
            <div className="prose">
              <h2>{limits.title}</h2>
              <RichText text={limits.body ?? ""} />
            </div>
            {limits.table ? (
            <div className="table-box">
              <table>
                <caption>{limits.table.caption}</caption>
                <thead>
                  <tr>
                    <th scope="col" aria-label="Feature"><span className="sr-only">Feature</span></th>
                    {limits.table.columns.map((column) => <th key={column} scope="col">{column}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {limits.table.rows.map((row) => (
                    <tr key={row.cells[0]}>
                      {row.cells.map((cell, index) =>
                        index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>,
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            ) : null}
          </section>
        ) : null}

        {trust ? <CopySectionBlock section={trust} /> : null}

        {content.faq?.length ? (
          <section className="sec">
            <FaqList faq={content.faq} />
          </section>
        ) : null}

        <section className="closing">
          <p className="lede">Not sure yet? The whole tool works without a plan.</p>
          <a className="btn-secondary cta" href="/#nightcore-tool">Make a nightcore first</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
