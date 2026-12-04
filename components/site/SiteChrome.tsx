"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import type { ChromeConfig, ChromeLink } from "../../lib/chrome-config";
import { signInAvailable } from "../../lib/launch-state";
import { uiStringsFor } from "../../lib/ui-strings";
import { SiteAnalytics } from "./SiteAnalytics";

type ChromeProps = {
  config: ChromeConfig;
  currentPath?: string;
  language?: string;
};

function isCurrent(currentPath: string | undefined, href: string): boolean {
  if (!currentPath) return false;
  const clean = (value: string) => value.replace(/\/+$/, "") || "/";
  return clean(currentPath) === clean(href);
}

export function SiteHeader({ config, currentPath, language }: ChromeProps) {
  const ui = uiStringsFor(language ?? config.language ?? "en");
  const pathname = usePathname();
  const path = currentPath ?? pathname ?? undefined;
  const links: ChromeLink[] = config.nav ?? [];
  const onHome = isCurrent(path, "/");

  // The header's links are behind one toggle on a phone, where the full row
  // does not fit. The toggle is a real button: Enter/Space opens it, Escape
  // closes it and puts focus back on the button.
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <a className="skip-link" href="#main">
        {ui.skipToContent}
      </a>
      <header className="site-header">
        <div className="site-header__inner">
          <Link prefetch={false} className="brand" href="/" aria-label={config.brandName}>
            {config.brandLogo ? (
              // The mark is decorative; the words beside it carry the name.
              <img className="brand__mark" src={config.brandLogo} alt="" width={26} height={26} />
            ) : null}
            <span className="brand__name">{config.brandName}</span>
          </Link>
          <nav
            id={menuId}
            className={open ? "nav is-open" : "nav"}
            aria-label={ui.navLabel}
          >
            {links.map((link) => (
              <Link
                prefetch={false}
                key={link.href}
                className="nav__link"
                href={link.href}
                onClick={() => setOpen(false)}
                aria-current={isCurrent(path, link.href) ? "page" : undefined}
              >
                {link.label}
              </Link>
            ))}
            {onHome ? null : (
              <Link prefetch={false} className="nav__cta" href="/#tool" onClick={() => setOpen(false)}>
                {ui.makeNightcore}
              </Link>
            )}
          </nav>
          <button
            ref={toggleRef}
            type="button"
            className="menu-toggle"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((value) => !value)}
          >
            <span className="menu-toggle__bars" aria-hidden="true" />
            {open ? "Close" : "Menu"}
          </button>
          {/* The header carries the site's sign-in everywhere it is offered; on
              the home page the tool's own start button sits in the first screen,
              so a second button with the same words would be a duplicate. */}
          <div className="header-actions">
            {signInAvailable ? (
              <a
                className="header-actions__signin"
                href="/api/auth/google/start"
                data-shipsite-google-login
              >
                Sign in with Google
              </a>
            ) : null}
            {onHome ? null : (
              <Link prefetch={false} className="btn btn--secondary header-actions__cta" href="/#tool">
                {ui.makeNightcore}
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function dayLabel(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day || !MONTHS[month - 1]) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** Every public route the site shows is reachable from the footer: the curated
 *  groups first, and the pages the design added after the nav was written. */
export function SiteFooter({ config, language }: ChromeProps) {
  const ui = uiStringsFor(language ?? config.language ?? "en");
  const groups = config.footerGroups ?? [];
  const remaining = config.pages ?? [];
  const siteUpdated = config.siteUpdated;
  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer__grid">
          <div className="footer__brand">
            <Link prefetch={false} href="/" className="brand" aria-label={config.brandName}>
              {config.brandLogo ? (
                <img className="brand__mark" src={config.brandLogo} alt="" width={24} height={24} />
              ) : null}
              <span className="brand__name">{config.brandName}</span>
            </Link>
            {config.footerNote ? <p className="footer__small">{config.footerNote}</p> : null}
            <p className="footer__small footer__built">
              <a href="https://shipsite.ai" rel="noopener noreferrer">Made with ShipSite.ai</a>
            </p>
            {siteUpdated ? (
              <p className="footer__small footer__updated">
                {ui.lastUpdated}{" "}
                <time dateTime={siteUpdated}>{dayLabel(siteUpdated)}</time>
              </p>
            ) : null}
          </div>
          {groups.map((group) => (
            <div className="footer__group" key={group.title}>
              <h2>{group.title}</h2>
              <ul className="footer__links">
                {group.links.map((link) => (
                  <li key={`${group.title}-${link.href}`}>
                    <Link prefetch={false} href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {remaining.length ? (
            <div className="footer__group">
              <h2>{ui.footerPages}</h2>
              <ul className="footer__links">
                {remaining.map((link) => (
                  <li key={`pages-${link.href}`}>
                    <Link prefetch={false} href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <SiteAnalytics />
      </div>
    </footer>
  );
}
