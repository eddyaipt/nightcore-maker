import alternatives from "@/content/nightcore-maker-alternatives.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { RichText } from "./RichText";

type Item = { title?: string; body?: string; text?: string };

const doc = alternatives as unknown as {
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

const SOLO_LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/;

/**
 * Some cards carry the tool's name as their heading and the only link as a
 * bare link with the same words. The heading then becomes the link, so the
 * name appears once on the card and the card still reaches the source.
 */
function soloLink(item: Item): { label: string; href: string } | null {
  const match = SOLO_LINK.exec(itemText(item).trim());
  return match ? { label: match[1], href: match[2] } : null;
}

/** The comparison page: the site's own words about the other nightcore makers. */
export function AlternativesPage() {
  const ui = uiStringsFor(siteConfig.language);

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/nightcore-maker-alternatives/" />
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
                <div className="cards">
                  {section.items.map((item) => {
                    const link = soloLink(item);
                    const namedOnce = Boolean(item.title && link && link.label === item.title);
                    return (
                      <div className="card" key={item.title ?? itemText(item)}>
                        {item.title ? (
                          <h3>
                            {namedOnce && link ? (
                              <a href={link.href} rel="noopener noreferrer">{item.title}</a>
                            ) : (
                              item.title
                            )}
                          </h3>
                        ) : null}
                        {namedOnce ? null : (
                          <p>
                            <RichText text={itemText(item)} />
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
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
