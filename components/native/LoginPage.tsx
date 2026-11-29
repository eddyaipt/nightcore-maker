import Link from "next/link";

import login from "@/content/login.json";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { RichText } from "./RichText";
import { signInAvailable } from "@/lib/launch-state";

import { AuthNotice, SignInControl } from "./SignInControl";

type Copy = {
  id: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[] | string[];
};

const doc = login as unknown as {
  h1: string;
  heroText?: string;
  sections?: Copy[];
};

export function LoginPage() {
  const ui = uiStringsFor("en");
  const sections = doc.sections ?? [];

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/login/" />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={doc.h1} lede={doc.heroText} />
          <div className="panel">
            <AuthNotice ui={ui} />
            <p className="panel__note">{signInAvailable ? ui.signInPitch : ui.accountsSoon}</p>
            <div className="panel__actions">
              {signInAvailable ? (
                <SignInControl ui={ui} className="btn btn--primary" withNote />
              ) : null}
              <Link
                prefetch={false}
                className={signInAvailable ? "btn btn--secondary" : "btn btn--primary"}
                href="/#tool"
              >
                {ui.makeNightcore}
              </Link>
            </div>
          </div>
          <div className="doc">
            <div className="doc__body">
              {sections.map((section) => (
                <section className="section" key={section.id} id={section.id}>
                  {section.title ? <h2 className="section__title">{section.title}</h2> : null}
                  {section.body ? (
                    <p className="section__body">
                      <RichText text={section.body} />
                    </p>
                  ) : null}
                  {Array.isArray(section.items) && section.items.length ? (
                    <ul className="section__list">
                      {section.items.map((item, index) => (
                        <li key={index}>
                          {typeof item === "string" ? (
                            <RichText text={item} />
                          ) : (
                            <>
                              {item.title ? <strong>{item.title}</strong> : null}
                              {item.title && item.body ? " " : null}
                              {item.body ? <RichText text={item.body} /> : null}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>
          </div>
        </div>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}
