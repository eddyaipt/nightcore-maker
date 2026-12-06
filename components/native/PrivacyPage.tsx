import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { RichText, CopySectionBlock, FaqList, type CopyFaq } from "@/components/site/Sections";
import type { PageProps } from "./types";

/** /privacy/ — how a song, an account and a payment are treated. Reading page. */
export default function PrivacyPage({ content, config }: PageProps) {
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
          <p className="lede">Want something deleted, or a fact on this page checked? Ask directly.</p>
          <a className="btn-secondary cta" href="/contact/">Contact us</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
