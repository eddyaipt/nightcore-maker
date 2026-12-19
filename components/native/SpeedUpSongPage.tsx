import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichText, type CopyFaq } from "@/components/site/Sections";
import type { PageProps } from "./types";

/** /speed-up-song/ — a guide for the search "speed up song". The tool stays on the homepage. */
export default function SpeedUpSongPage({ content, config }: PageProps) {
  const sections = content.sections ?? [];
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1 className="text-display">{content.h1}</h1>
          <div className="lede">
            <RichText text={content.heroText ?? ""} />
          </div>
          <a className="btn-primary cta" href="/#nightcore-tool">Open the nightcore maker</a>
        </section>
        <figure className="guide-figure">
          <img
            src="/images/speed-length.svg"
            alt="A 3:00 song drawn as a bar, with the same song at 1.25× ending at 2:24"
            width={760}
            height={220}
          />
          <figcaption>At 1.25× a three-minute song ends forty seconds sooner. The tool’s length bar shows the same cut.</figcaption>
        </figure>
        <div className="reading">
          {content.directAnswer ? (
            <div className="prose">
              <RichText text={content.directAnswer} />
            </div>
          ) : null}
          {sections.map((section, index) => (
            <div key={section.id}>
              <CopySectionBlock section={section} />
              {index === 0 ? (
                <figure className="guide-figure">
                  <img
                    src="/images/pitch-with-speed.svg"
                    alt="Two pitch paths: one rising about four semitones as speed goes to 1.25×, one staying flat"
                    width={760}
                    height={220}
                  />
                  <figcaption>Nightcore lifts pitch with speed. Hold steady keeps the original key while the song still gets shorter.</figcaption>
                </figure>
              ) : null}
            </div>
          ))}
        </div>
        {content.faq?.length ? <FaqList faq={content.faq as CopyFaq[]} /> : null}
        <section className="closing">
          <p className="lede">The maker is on the homepage. Drop a song there and the new length plays at once.</p>
          <a className="btn-primary cta" href="/#nightcore-tool">Open the nightcore maker</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
