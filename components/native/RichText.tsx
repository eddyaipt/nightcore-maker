"use client";

import { gatedRoute } from "@/lib/launch-state";

import Link from "next/link";

type Props = { text: string };

/**
 * Approved copy carries inline links in markdown form. They must render as real
 * links (the page promises a way into the tool), never as literal brackets.
 */
export function RichText({ text }: Props) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, index) => {
        const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (!match) return <span key={index}>{part}</span>;
        const [, label, href] = match;
        // A free-first launch has no account and nothing to buy: the copy keeps
        // its words but the page offers no door to the sign-in or checkout page
        // until the owner switches those on.
        if (gatedRoute(href)) return <span key={index}>{label}</span>;
        if (/^(https?:|mailto:|tel:)/i.test(href)) {
          return (
            <a key={index} href={href} rel="noopener noreferrer">
              {label}
            </a>
          );
        }
        return (
          <Link prefetch={false} key={index} href={href}>
            {label}
          </Link>
        );
      })}
    </>
  );
}
