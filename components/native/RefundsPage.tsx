import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichInline, RichText, type CopyFaq, type CopySection } from "@/components/site/Sections";
import type { PageProps } from "./types";

/**
 * /refunds/ — the search contract's trust alias of /refund/ (noindex,
 * self-canonical). Same questions, answered for the visitor who arrived on
 * this address; the plan's legal page /refund/ stays the indexed one.
 */
export default function RefundsPage({ content, config }: PageProps) {
  const sections = (content.sections ?? []) as CopySection[];
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1>{content.h1}</h1>
          <div className="lede"><RichText text={content.heroText ?? ""} /></div>
        </section>
        <div className="reading">
          {sections.map((section) => (
            <section className="sec" id={section.id} key={section.id}>
              <h2 id={section.id}>{section.title}</h2>
              {section.body ? (
                <div className="prose">
                  <RichText text={section.body} />
                </div>
              ) : null}
              {section.items?.length ? (
                <ul className="points">
                  {section.items.map((item) => (
                    <li key={item.title ?? item.body}>
                      <strong>{item.title}</strong>
                      {item.body ? <span> <RichInline text={item.body} /></span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
        {content.faq?.length ? <FaqList faq={content.faq as CopyFaq[]} /> : null}
        <section className="closing">
          <p className="lede">A charge that needs looking at starts with one message.</p>
          <a className="btn-primary cta" href="/contact/">Open the contact form</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
