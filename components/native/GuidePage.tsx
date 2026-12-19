import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichText, type CopyFaq } from "@/components/site/Sections";
import type { PageProps } from "./types";

/** Shared informational guide page (e.g. /what-is-nightcore/) with direct answer, sections, FAQ and CTA. */
export default function GuidePage({ content, config }: PageProps) {
  const sections = content.sections ?? [];
  const primaryHref = content.ctas?.[0]?.href ?? "/#nightcore-tool";
  const primaryLabel = content.ctas?.[0]?.label ?? "Make a nightcore song";

  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1 className="text-display">{content.h1}</h1>
          <div className="lede">
            <RichText text={content.heroText ?? ""} />
          </div>
          <a className="btn-primary cta" href={primaryHref}>
            {primaryLabel}
          </a>
        </section>

        {content.directAnswer ? (
          <section className="sec" id="answer">
            <div className="reading">
              <div className="prose">
                <RichText text={content.directAnswer} />
              </div>
            </div>
          </section>
        ) : null}

        <div className="reading">
          {sections.map((section) => (
            <CopySectionBlock key={section.id} section={section} />
          ))}
        </div>

        {content.faq?.length ? (
          <section className="sec" id="faq">
            <FaqList faq={content.faq as CopyFaq[]} />
          </section>
        ) : null}

        <section className="closing">
          <div className="lede">
            <RichText text="Ready to hear a track from your library sped up? Open the [nightcore maker](/#nightcore-tool) or explore [daycore](/daycore/) and [slowed + reverb](/slowed-and-reverb/)." />
          </div>
          <a className="btn-primary cta" href={primaryHref}>
            {primaryLabel}
          </a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
