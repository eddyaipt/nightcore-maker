import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichText, type CopySection, type CopyFaq, type CopyLink } from "@/components/site/Sections";
import NightcoreConsole from "./NightcoreConsole";
import { uiStringsFor } from "@/lib/ui-strings";
import type { PageProps } from "./types";

export default function HomePage({ content, config }: PageProps) {
  const brand = config.brandName;
  const language = config.language ?? "en";
  const [getBack, answer, howItWorks, limits, ready] = content.sections;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="stage">
          <div className="intro">
            <h1>{content.h1}</h1>
            <p className="lede">{content.heroText ?? "Turn a song on your device into nightcore: hear the preview, then download the whole sped-up version."}</p>

          </div>
          <NightcoreConsole ui={uiStringsFor(language)} />
        </section>

        {getBack ? (
          <section className="sec" id={getBack.id}>
            <div className="prose">
              <h2>{getBack.title}</h2>
              {getBack.body ? <RichText text={getBack.body} /> : null}
              <figure className="guide-figure">
                <img src="/images/speed-length.svg" alt="A 3:00 song drawn as a full bar, and the same song at 1.25× ending at 2:24" width={760} height={220} />
                <figcaption>At 1.25× a three-minute song ends about 36 seconds sooner.</figcaption>
              </figure>
            </div>
          </section>
        ) : null}

        {answer ? (
          <section className="sec" id={answer.id}>
            <div className="reading">
              <h2>{answer.title}</h2>
              {answer.body ? <RichText text={answer.body} /> : null}
              <img
                className="hero-media"
                src="/images/booth-hands.png"
                alt="A hand rests on a laptop trackpad at a dark desk beside a mug"
              />
              <p className="attrib">Photo: Junior Teixeira via Pexels</p>
              <figure className="guide-figure">
                <img src="/images/pitch-with-speed.svg" alt="Pitch rising about four semitones as speed reaches 1.25×, beside a flat line that holds the original key" width={760} height={220} />
                <figcaption>Classic nightcore lifts pitch with speed. Hold steady keeps the original key.</figcaption>
              </figure>
            </div>
            {(answer.items ?? []).length ? (
              <div className="cards cards-5">
                {(answer.items ?? []).map((item) => (
                  <div className="card" key={item.title}>
                    <h3>{item.title}</h3>
                    <RichText text={item.body ?? ""} />
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {howItWorks ? (
          <section className="sec" id="how-it-works">
            <div className="cols">
              <img
                src="/images/cable-hands.png"
                alt="A hand holds four colour-coded audio connectors"
                style={{ width: "100%", borderRadius: "var(--radius)", filter: "brightness(.85)" }}
              />
              <div>
                <div className="prose">
                  <h2>{howItWorks.title}</h2>
                  {howItWorks.body ? <RichText text={howItWorks.body} /> : null}
                </div>
                <ol className="steps">
                  {(howItWorks.steps ?? []).map((step) => (
                    <li key={step.title}>
                      <div>
                        <h3>{step.title}</h3>
                        <RichText text={step.body} />
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>
        ) : null}

        {ready ? (
          <section className="sec" id="try">
            <div className="reading">
              <h2>{ready.title}</h2>
              <div className="prose">
                <RichText text={ready.body} />
              </div>
              <a className="cta" href="#nightcore-tool">Make my nightcore</a>
            </div>
          </section>
        ) : null}

        {limits ? (
          <section className="sec" id="limits">
            <div className="cols">
              <img
                src="/images/speaker-close.png"
                alt="Close-up of a copper-toned woven speaker cone"
                style={{ width: "100%", borderRadius: "var(--radius)", filter: "brightness(.85)" }}
              />
              <div>
                <div className="prose">
                  <h2>{limits.title}</h2>
                  {limits.body ? <RichText text={limits.body} /> : null}
                </div>
                <div className="cards">
                  {(limits.items ?? []).map((item) => (
                    <div className="card" key={item.title}>
                      <h3>{item.title}</h3>
                      <RichText text={item.body ?? ""} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <section className="sec" id="faq">
          <div className="reading">
            <h2>Questions</h2>
            <FaqList faq={content.faq ?? []} />
          </div>
        </section>

        <section className="closing">
          <p className="lede">A song on your device is all this takes.</p>
          <a className="btn-primary cta" href="#nightcore-tool">{content.ctas?.[0]?.label ?? "Make my nightcore"}</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
