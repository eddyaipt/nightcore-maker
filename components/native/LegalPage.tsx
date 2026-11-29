import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { PageSections, type Section } from "./PageSections";
import { RichText } from "./RichText";

export type LegalDoc = {
  h1: string;
  description?: string;
  sections?: unknown;
  faq?: { question: string; answer: string }[];
};

/**
 * A legal document: the page's own words in a reading column, with its sections
 * listed beside them so a visitor can jump to the clause they came for.
 */
export function LegalPage({ doc, currentPath }: { doc: LegalDoc; currentPath: string }) {
  const ui = uiStringsFor("en");
  const sections = (doc.sections ?? []) as Section[];
  const faq = doc.faq ?? [];

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath={currentPath} />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={doc.h1} lede={doc.description} />
          <div className="pg-grid">
            <nav className="pg-rail" aria-label={ui.onThisPage}>
              <ol>
                {sections.map((section) => (
                  <li key={section.id}>
                    <a href={`#${section.id}`}>{section.title ?? section.id}</a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="pg-grid__body">
              <PageSections sections={sections} />
              {faq.length > 0 ? (
                <section className="faq" aria-labelledby="doc-faq">
                  <h2 id="doc-faq" className="section__title">
                    {ui.questions}
                  </h2>
                  {faq.map((item) => (
                    <details className="faq__item" key={item.question}>
                      <summary>{item.question}</summary>
                      <p className="faq__answer">
                        <RichText text={item.answer} />
                      </p>
                    </details>
                  ))}
                </section>
              ) : null}
            </div>
          </div>
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
