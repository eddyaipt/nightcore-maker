import contact from "@/content/contact.json";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { ContactForm } from "./ContactForm";
import { PageHead } from "./PageHead";
import { PageSections, type Section } from "./PageSections";

type ContactCopy = {
  h1: string;
  description?: string;
  heroText?: string;
  sections?: Section[];
};

const copy = contact as unknown as ContactCopy;
const sections = copy.sections ?? [];

export function ContactPage() {
  const ui = uiStringsFor("en");

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/contact/" />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={copy.h1} lede={copy.description ?? copy.heroText} />
          <div className="contact-grid">
            <ContactForm ui={ui} />
            <aside className="contact-aside">
              <PageSections sections={sections} />
            </aside>
          </div>
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
