import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichText, type CopySection, type CopyFaq, type CopyLink } from "@/components/site/Sections";
import NightcoreConsole from "./NightcoreConsole";
import { uiStringsFor } from "@/lib/ui-strings";
import type { PageProps } from "./types";

export default function HomePage({ content, config }: PageProps) {
  const brand = config.brandName;
  const language = config.language ?? "en";
  const [getBack, answer, howItWorks, limits] = content.sections;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="stage">
          <div className="intro">
            <h1>{content.h1}</h1>
            <p className="lede">{content.heroText ?? "Turn a song on your device into nightcore: hear the preview, then download the whole sped-up version."}</p>

            <img
              className="hero-media"
              src="/images/booth-hands.png"
              alt="A hand rests on a laptop trackpad at a dark desk beside a mug"
            />
            <p className="attrib">Photo: Junior Teixeira via Pexels</p>
          </div>
          <NightcoreConsole ui={uiStringsFor(language)} />
        </section>

        {getBack ? (
          <section className="sec" id={getBack.id}>
            <div className="prose">
              <h2 id={getBack.id}>{getBack.title}</h2>
              {getBack.body ? <RichText text={getBack.body} /> : null}
            </div>
          </section>
        ) : null}

        {answer ? (
          <section className="sec">
            <div className="cols">
              <div className="prose">
                <h2 id={answer.id}>{answer.title}</h2>
                {answer.body ? <RichText text={answer.body} /> : null}
              </div>
              <div className="cards">
                {(answer.items ?? []).map((item) => (
                  <div className="card" key={item.title}>
                    <h3>{item.title}</h3>
                    <RichText text={item.body ?? ""} />
                  </div>
                ))}
              </div>
            </div>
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
                  <h2 id={howItWorks.id}>{howItWorks.title}</h2>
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
                  <h2 id={limits.id}>{limits.title}</h2>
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

        <section className="sec">
          <FaqList faq={content.faq ?? []} />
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
