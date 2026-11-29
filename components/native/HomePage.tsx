import { DeviceChain, LengthMath } from "./HomeFigures";
import { NightcoreTool } from "./NightcoreTool";
import { PageSections, type Section } from "./PageSections";
import { RichText } from "./RichText";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import home from "@/content/home.json";
import { uiStringsFor } from "@/lib/ui-strings";

type FaqItem = { question: string; answer: string };

export function HomePage() {
  const ui = uiStringsFor("en");
  const sentences = String(home.heroText ?? "").split(/(?<=[.!?])\s+/).filter(Boolean);
  const lede = sentences.slice(0, 2).join(" ");
  const note = sentences.slice(2).join(" ");
  const sections = (home.sections ?? []) as unknown as Section[];
  const faq = ((home as { faq?: FaqItem[] }).faq ?? []) as FaqItem[];

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/" />
      <main id="main">
        <div className="shell hero">
          <div className="hero__copy">
            <h1>{home.h1}</h1>
            <p className="hero__lede">
              <RichText text={lede} />
            </p>
          </div>
          <figure className="hero__photo">
            <img
              src="/images/derived/booth-hands.w960.webp"
              srcSet="/images/derived/booth-hands.w480.webp 480w, /images/derived/booth-hands.w960.webp 960w, /images/derived/booth-hands.w1440.webp 1440w"
              sizes="(max-width: 960px) 90vw, 420px"
              width={960}
              height={640}
              alt="A hand resting on a laptop's trackpad in a dark room, the screen showing a photo of the Eiffel Tower."
            />
          </figure>
          <div className="hero__tool" id="tool">
            <NightcoreTool ui={ui} />
            {note ? (
              <p className="hero__note">
                <RichText text={note} />
              </p>
            ) : null}
          </div>
        </div>

        <div className="shell page-body">
          <PageSections
            sections={sections}
            extras={{ answer: <LengthMath />, "how-it-works": <DeviceChain /> }}
          />
          {faq.length > 0 ? (
            <section className="section" id="questions">
              <h2 className="section__title">{ui.questions}</h2>
              <div className="faq">
                {faq.map((item) => (
                  <details className="faq__item" key={item.question}>
                    <summary>{item.question}</summary>
                    <p className="prose">
                      <RichText text={item.answer} />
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
