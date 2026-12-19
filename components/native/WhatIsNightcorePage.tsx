import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, RichText } from "@/components/site/Sections";
import type { PageProps } from "./types";

/** /what-is-nightcore/ — the explainer for "what is nightcore". The tool stays on the homepage. */
export default function WhatIsNightcorePage({ content, config }: PageProps) {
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
        <div className="reading">
          {sections.map((section) => (
            <div key={section.id}>
              <CopySectionBlock section={section} />
              {section.id === "sound" ? (
                <figure className="guide-figure">
                  <audio controls preload="none" src="/audio/nightcore-demo-125.mp3">
                    Your browser does not support the audio element.
                  </audio>
                  <figcaption>
                    A public-domain example, rendered at 1.25× speed with the pitch raised to match.
                  </figcaption>
                </figure>
              ) : null}
            </div>
          ))}
        </div>
        <section className="closing">
          <p className="lede">The maker is on the homepage. Drop a song there and the nightcore version plays at once.</p>
          <a className="btn-primary cta" href="/#nightcore-tool">Open the nightcore maker</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
