import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichText } from "@/components/site/Sections";
import type { PageProps } from "./types";

/** /checkout/ — what a plan charges and how it is stopped; buying starts on /pricing/. */
export default function CheckoutPage({ content, config }: PageProps) {
  const brand = config.brandName;
  const [plans, limits, trust] = content.sections;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1>{content.h1}</h1>
          <p className="lede">
            <RichText text={content.heroText ?? ""} />
          </p>
        </section>

        <section className="sec" id={plans.id}>
          <div className="prose">
            <h2 id={`${plans.id}-h`}>{plans.title}</h2>
            <p>
              {plans.body} Buying starts on the <a href="/pricing/">pricing page</a>: you sign in with Google first, then Waffo's hosted checkout opens.
            </p>
            <ul>
              {plans.items?.map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong> — <RichText text={item.body ?? ""} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        {limits?.table ? (
          <section className="sec" id={limits.id}>
            <div className="prose">
              <h2>{limits.title}</h2>
              <RichText text={limits.body ?? ""} />
            </div>
            <div className="table-box">
              <table>
                <caption>{limits.table.caption}</caption>
                <thead>
                  <tr>{limits.table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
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
          <a className="btn-secondary cta" href="/#tool">Make a nightcore first</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
