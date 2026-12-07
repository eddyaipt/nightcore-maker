import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { RichText, CopySectionBlock, FaqList, type CopyFaq } from "@/components/site/Sections";
import type { PageProps } from "./types";

/** /terms/ — the rules for using the tool and buying a plan. Reading page. */
export default function TermsPage({ content, config }: PageProps) {
  const brand = config.brandName;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1>{content.h1}</h1>
          <div className="lede"><RichText text={content.heroText ?? ""} /></div>
        </section>
        <div className="reading">
          {(content.sections ?? []).map((section) => (
            <CopySectionBlock key={section.id} section={section} />
          ))}
        </div>
        {content.faq?.length ? <FaqList faq={content.faq as CopyFaq[]} /> : null}
        <section className="closing">
          <p className="lede">The terms describe the tool — it is one screen away.</p>
          <a className="btn-secondary cta" href="/#nightcore-tool">Make a nightcore</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
