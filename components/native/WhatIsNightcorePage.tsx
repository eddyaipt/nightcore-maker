import guide from "@/content/what-is-nightcore.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { RichText } from "./RichText";

type Item = { title?: string; body?: string; text?: string };

const doc = guide as unknown as {
  h1: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: {
    id: string;
    title?: string;
    body?: string;
    items?: Item[];
  }[];
  faq?: { question: string; answer: string }[];
};

/**
 * The approved copy stores a section's body as paragraphs separated by a blank
 * line. Each one is its own paragraph on the page, with the words untouched.
 */
function paragraphs(body: string): string[] {
  return body
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function itemText(item: Item): string {
  return item.body ?? item.text ?? "";
}

/** The definition page: what nightcore means, and how one is made here. */
export function WhatIsNightcorePage() {
  const ui = uiStringsFor(siteConfig.language);

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/what-is-nightcore/" />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead
            title={doc.h1}
            lede={doc.heroText}
            ctas={doc.ctas?.map((cta) => ({ label: cta.label, href: cta.href }))}
          />

          {doc.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="section"
              aria-labelledby={section.title ? `${section.id}-title` : undefined}
            >
              {section.title ? (
                <h2 className="section__title" id={`${section.id}-title`}>
                  {section.title}
                </h2>
              ) : null}

              {section.body ? (
                <div className="prose">
                  {paragraphs(section.body).map((part, index) => (
                    <p key={index}>
                      <RichText text={part} />
                    </p>
                  ))}
                </div>
              ) : null}

              {section.items && section.items.length > 0 ? (
                <ol className="steps">
                  {section.items.map((item, index) => (
                    <li key={item.title ?? index}>
                      <div className="step__text">
                        {item.title ? <strong>{item.title}</strong> : null}
                        <span>
                          <RichText text={itemText(item)} />
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          ))}

          {doc.faq && doc.faq.length > 0 ? (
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
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
