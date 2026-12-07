import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, RichText } from "@/components/site/Sections";
import { AccountArea } from "@/components/AccountArea";
import type { PageProps } from "./types";

/** /login/ — the Google sign-in is the page's one action; what it keeps sits beside it. */
export default function LoginPage({ content, config }: PageProps) {
  const sections = content.sections ?? [];
  const keeps = sections[0];
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1>{content.h1}</h1>
          <div className="lede"><RichText text={content.heroText ?? ""} /></div>
        </section>

        <section className="sec" id={keeps?.id ?? "sign-in"}>
          <div className="cols">
            <div className="login-panel">
              <AccountArea layout="list" />
              <p className="hint">
                The button above opens Google's sign-in window; no password is stored here.
              </p>
            </div>
            {keeps ? (
              <div className="prose">
                <h2>{keeps.title}</h2>
                <RichText text={keeps.body ?? ""} />
                {(keeps.items ?? []).map((item) => (
                  <div key={item.title}>
                    <h3>{item.title}</h3>
                    <RichText text={item.body ?? ""} />
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        {sections.slice(1).map((section) => (
          <CopySectionBlock key={section.id} section={section} />
        ))}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
