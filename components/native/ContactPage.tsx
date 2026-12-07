import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, RichText } from "@/components/site/Sections";
import { ContactForm } from "@/components/site/ContactForm";
import type { PageProps } from "./types";

/** /contact/ — the form first, full measure; the guidance sections follow it. */
export default function ContactPage({ content, config }: PageProps) {
  const sections = content.sections ?? [];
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

        {sections.map((section) => (
          <CopySectionBlock key={section.id} section={section} />
        ))}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
