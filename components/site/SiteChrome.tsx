"use client";

import { useId, useRef, useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { AccountArea } from "@/components/AccountArea";
import FunnelEvents from "@/components/site/FunnelEvents";
import type { SiteConfig } from "@/lib/content";

function BrandMark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#ff4f8b" />
      <rect x="16" y="34" width="8" height="14" rx="3" fill="#2a0714" />
      <rect x="28" y="26" width="8" height="22" rx="3" fill="#2a0714" />
      <rect x="40" y="16" width="8" height="32" rx="3" fill="#2a0714" />
    </svg>
  );
}

function isActive(href: string, path: string): boolean {
  const base = href.replace(/\/$/, "") || "/";
  return base === "/" ? path === "/" : path === base || path === `${base}/`;
}

/** The site header: brand, one short nav row, the account area at the far right, a phone menu. */
export function SiteHeader({
  config,
  currentPath,
}: {
  config: SiteConfig;
  currentPath?: string;
}) {
  const fromRouter = usePathname();
  const path = currentPath ?? fromRouter ?? "/";
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const inBtn = btnRef.current?.contains(target) ?? false;
      const inPanel = panelRef.current?.contains(target) ?? false;
      if (!inBtn && !inPanel) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <FunnelEvents />
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="header-row">
        <a className="brand" href="/">
        {config.brandLogo ? (
          <img className="brand-logo" src={config.brandLogo} alt="" />
        ) : (
          <BrandMark />
        )}
        {config.brandName}
      </a>
      <nav className="links" aria-label="Main">
        {config.nav.map((link) => (
          <a key={link.href} href={link.href} aria-current={isActive(link.href, path) ? "page" : undefined}>
            {link.label}
          </a>
        ))}
      </nav>
      <span className="spacer" />
      <AccountArea className="bar-account" />
      <button
        type="button"
        ref={btnRef}
        className="menu-btn"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Close" : "Menu"}
      </button>
        </div>
        {open && (
        <div id={menuId} ref={panelRef} className="menu-panel">
          {config.nav.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
              {link.label}
            </a>
          ))}
          <AccountArea layout="list" />
        </div>
        )}
    </header>
    </>
  );
}

/** The site footer: the nav's map in groups, then the smallprint. */
export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups ?? [];
  return (
    <footer>
      <div className="fgroups">
        {groups.map((group) => (
          <div key={group.title}>
            <h3>{group.title}</h3>
            <ul>
              {group.links.map((link) => (
                <li key={link.href}><a href={link.href}>{link.label}</a></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="fnote">{config.footerNote ?? ""} Content last updated <time dateTime="2026-12-08">8 December 2026</time></p>
    </footer>
  );
}
