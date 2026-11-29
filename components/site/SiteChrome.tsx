"use client";

import { useEffect, useState } from "react";
import { siteConfig, type SiteConfig } from "@/lib/site-config";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";

type ChromeProps = {
  config?: SiteConfig;
  language?: string;
};

function BrandMark({ config }: { config: SiteConfig }) {
  return (
    <a className="brand" href="/">
      {config.brandLogo ? (
        <img src={config.brandLogo} alt="" width={28} height={28} />
      ) : null}
      <span>{config.brandName}</span>
    </a>
  );
}

export function SiteHeader({ config = siteConfig, language = "en" }: ChromeProps) {
  const ui = uiStringsFor(language);
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!cancelled && body && body.signedIn) setSignedIn(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <header className="site-header">
      <a className="skip-link" href="#content">
        {ui.skipToContent}
      </a>
      <div className="shell header-bar">
        <BrandMark config={config} />
        <nav className="header-nav" aria-label={ui.navLabel}>
          {config.nav.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          {signedIn ? (
            <a className="header-account" href="/account/">
              {ui.account}
            </a>
          ) : (
            <a className="header-signin" href="/login/" data-shipsite-google-login>
              {ui.signIn}
            </a>
          )}
          <button
            type="button"
            className="menu-button"
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? ui.closeMenu : ui.openMenu}
          </button>
        </div>
      </div>
      {open ? (
        <div className="header-menu" id="site-menu">
          <nav aria-label={ui.navLabel}>
            {config.nav.map((item) => (
              <a key={item.href} href={item.href} onClick={() => setOpen(false)}>
                {item.label}
              </a>
            ))}
            {signedIn ? (
              <a href="/account/">{ui.account}</a>
            ) : (
              <a href="/login/" data-shipsite-google-login>
                {ui.signIn}
              </a>
            )}
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter({ config = siteConfig, language = "en" }: ChromeProps) {
  const ui = uiStringsFor(language);
  void ui;
  return (
    <footer className="site-footer">
      <div className="shell footer-grid">
        {(config.footerGroups ?? []).map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <p className="footer-title">{group.title}</p>
            <ul>
              {group.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="shell footer-note">
        <p>{config.footerNote}</p>
        {config.freePlanCredit ? (
          <p>
            <a href={config.freePlanCredit.href}>{config.freePlanCredit.label}</a>
          </p>
        ) : null}
      </div>
    </footer>
  );
}
