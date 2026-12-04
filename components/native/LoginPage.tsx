import Link from "next/link";

import login from "@/content/login.json";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { chromeConfig } from "@/lib/chrome-config";
import { signInAvailable } from "@/lib/launch-state";
import { uiStringsFor } from "@/lib/ui-strings";

import { PageHead } from "./PageHead";
import { RichText } from "./RichText";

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

/**
 * The sign-in page. With the owner's Google client connected it is the page's
 * own sign-in action (the header carries the same control everywhere); when
 * sign-in is not connected the page says so plainly instead of offering a door
 * into a route the Worker has not turned on. Which one it is comes from
 * `signInAvailable` in lib/launch-state.ts.
 */
export function LoginPage() {
  const ui = uiStringsFor("en");
  const sections = doc.sections ?? [];

  return (
    <>
      <SiteHeader config={chromeConfig} currentPath="/login/" />
      <main id="main" className="pg">
        <div className="shell">
          <PageHead title={doc.h1} lede={doc.heroText} />
          <div className="panel" data-login-panel>
            {signInAvailable ? (
              <>
                <p className="panel__note">
                  Sign in with Google to keep a paid plan and your saved setups on every device. The
                  nightcore maker stays free and needs no account.
                </p>
                <div className="panel__actions">
                  <a
                    className="btn btn--primary"
                    href="/api/auth/google/start"
                    data-shipsite-google-login
                  >
                    Sign in with Google
                  </a>
                  <Link prefetch={false} className="btn btn--secondary" href="/pricing/">
                    {ui.upgrade}
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="panel__note">{ui.signInUnavailable}</p>
                <p className="panel__note">{ui.accountsSoon}</p>
                <div className="panel__actions">
                  <Link prefetch={false} className="btn btn--primary" href="/#tool">
                    {ui.makeNightcore}
                  </Link>
                  <Link prefetch={false} className="btn btn--secondary" href="/pricing/">
                    {ui.upgrade}
                  </Link>
                </div>
              </>
            )}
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
