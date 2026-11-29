import { NightcoreTool } from "@/components/native/NightcoreTool";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import home from "@/content/home.json";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

type Section = {
  id: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string; name?: string; text?: string }[];
  steps?: { title?: string; body?: string }[];
};

export function HomePage() {
  const ui = uiStringsFor("en");
  const sections = (home.sections ?? []) as Section[];

  return (
    <>
      <SiteHeader />
      <main id="content">
        <section className="hero">
          <div className="shell hero-grid">
            <div className="hero-copy">
              <h1>{home.h1}</h1>
              <p className="lede">{home.heroText}</p>
            </div>
            <NightcoreTool ui={ui} />
          </div>
        </section>
        {sections.map((section) => (
          <section key={section.id} className={`band band-${section.id}`} id={section.id}>
            <div className="shell reading">
              {section.title ? <h2>{section.title}</h2> : null}
              {section.body ? <p>{section.body}</p> : null}
              {section.steps ? (
                <ol className="steps">
                  {section.steps.map((step) => (
                    <li key={step.title}>
                      <strong>{step.title}</strong>
                      <span>{step.body}</span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {section.items ? (
                <ul className="facts">
                  {section.items.map((item) => (
                    <li key={item.title ?? item.name}>
                      {item.title || item.name ? <strong>{item.title ?? item.name}</strong> : null}
                      <span>{item.body ?? item.text}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>
        ))}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
