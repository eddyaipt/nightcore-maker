import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichText } from "@/components/site/Sections";
import { AccountArea } from "@/components/AccountArea";
import type { PageProps } from "./types";

/** /account/ — the account surface first, then what the page holds and what can change. */
export default function AccountPage({ content, config }: PageProps) {
  const brand = config.brandName;
  const [whatYouSee, change] = content.sections;
  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="page-head">
          <h1>{content.h1}</h1>
          <div className="lede"><RichText text={content.heroText ?? ""} /></div>
        </section>

        <section className="sec" id="panel">
          <div className="account-panel">
            <AccountArea layout="list" />
          </div>
        </section>

        {whatYouSee ? <CopySectionBlock section={whatYouSee} /> : null}
        {change ? <CopySectionBlock section={change} /> : null}

        {content.faq?.length ? (
          <section className="sec">
            <FaqList faq={content.faq} />
          </section>
        ) : null}

        <section className="closing">
          <div className="lede">
            <RichText text="Your songs never needed an account — [make a nightcore](/#nightcore-tool) any time." />
          </div>
          <a className="btn-primary cta" href="/">Make a nightcore from your song</a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
