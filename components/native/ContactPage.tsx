import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, RichText } from "@/components/site/Sections";
import { ContactForm } from "@/components/site/ContactForm";
import type { PageProps } from "./types";

/** /contact/ — the form first, full measure; the guidance sections follow it. */
export default function ContactPage({ content, config }: PageProps) {
  const brand = config.brandName;
  const [whatToWrite, cannot, reply] = content.sections;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1>{content.h1}</h1>
          <div className="lede"><RichText text={content.heroText ?? ""} /></div>
        </section>

        <section className="sec" id="write">
          <ContactForm />
        </section>

        {whatToWrite ? (
          <section className="sec" id={whatToWrite.id}>
            <div className="prose">
              <h2 id={whatToWrite.id}>{whatToWrite.title}</h2>
              <RichText text={whatToWrite.body ?? ""} />
            </div>
            <div className="cards cards-2">
              {(whatToWrite.items ?? []).map((item) => (
                <div className="card" key={item.title}>
                  <h3>{item.title}</h3>
                  <RichText text={item.body ?? ""} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {cannot ? <CopySectionBlock section={cannot} /> : null}
        {reply ? <CopySectionBlock section={reply} /> : null}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
