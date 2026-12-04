import guide from "@/content/what-is-nightcore.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";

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

/**
 * The definition page: what nightcore is, how it differs from a sped-up track
 * or a remix, and the way to make one — the same chrome, head and section
 * components as the alternatives page, so the guide reads as one of the site.
 */
export function WhatIsNightcorePage() {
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
                <div className="cards">
                  {section.items.map((item) => (
                    <div className="card" key={item.title ?? itemText(item)}>
                      {item.title ? <h3>{item.title}</h3> : null}
                      <p>
                        <RichText text={itemText(item)} />
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
