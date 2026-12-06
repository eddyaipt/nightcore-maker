import Link from "next/link";

import pricing from "@/content/pricing.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { salesOpen } from "@/lib/launch-state";
import { siteConfig } from "@/lib/site-config";
import { chromeConfig } from "@/lib/chrome-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { PricingTables } from "./PricingTables";
import { RichText } from "./RichText";

type TableRow = { cells?: string[] };
type Table = { caption?: string; columns?: string[]; rows?: TableRow[] };

const doc = pricing as unknown as {
  h1: string;
  heroText?: string;
  sections: {
    id: string;
    title?: string;
    body?: string;
    items?: { title?: string; body?: string }[];
    table?: Table;
  }[];
  faq?: { question: string; answer: string }[];
};

export function PricingPage() {
  const ui = uiStringsFor(siteConfig.language);

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/pricing/" />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={doc.h1} lede={doc.heroText} />

          {salesOpen ? null : (
            <p className="pricing__trust pricing__notice">
              The paid plans are not on sale yet: card payment is not connected, so nothing is charged
              today. Every plan below shows what it will include. The nightcore maker on the{" "}
              <Link prefetch={false} href="/">
                home page
              </Link>{" "}
              is free and needs no account.
            </p>
          )}

          {doc.sections.map((section) => (
            <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
              {section.title ? (
                <h2 className="section__title" id={`${section.id}-title`}>
                  {section.title}
                </h2>
              ) : null}
              {section.body ? (
                <p className="section__body">
                  <RichText text={section.body} />
                </p>
              ) : null}
              {section.items?.length ? <PricingTables ui={ui} items={section.items} /> : null}
              {section.table ? (
                <div className="table-wrap">
                  <table className="compare">
                    {section.table.caption ? (
                      <caption className="compare__caption">{section.table.caption}</caption>
                    ) : null}
                    <thead>
                      <tr>
                        {(section.table.columns ?? []).map((column, index) => (
                          <th key={column} scope="col" className={index === 0 ? "compare__term" : undefined}>
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(section.table.rows ?? []).map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {(row.cells ?? []).map((cell, cellIndex) =>
                            cellIndex === 0 ? (
                              <th key={cellIndex} scope="row" className="compare__term">
                                {cell}
                              </th>
                            ) : (
                              <td key={cellIndex}>{cell}</td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ))}

          {doc.faq?.length ? (
            <section className="section" id="questions" aria-labelledby="questions-title">
              <h2 className="section__title" id="questions-title">
                {ui.questions}
              </h2>
              <div className="faq">
                {doc.faq.map((entry) => (
                  <details className="faq__item" key={entry.question}>
                    <summary className="faq__summary">{entry.question}</summary>
                    <p className="faq__answer">
                      <RichText text={entry.answer} />
                    </p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}

          <p className="pricing__trust">
            The paid plans are not chargeable yet. Questions about a plan go through the{" "}
            <Link prefetch={false} href="/contact/">
              contact page
            </Link>
            {"; the"}{" "}
            <Link prefetch={false} href="/refund/">
              refund page
            </Link>{" "}
            explains how refunds will work when checkout opens.
          </p>
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
