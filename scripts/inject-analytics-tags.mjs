// The owner's analytics measurement, written into the document itself.
//
// lib/site-config.json holds the owner's ids (`analyticsTags`, which Shipsite
// keeps current from the owner's settings — a new id needs no code). This
// postbuild step writes each vendor's loader into every page under dist/, so
// the HTML a browser, a crawler or anyone reading the page source receives
// already names the measurement instead of waiting for hydration.
//
// A preview build writes nothing: the gate below is the same
// NEXT_PUBLIC_BUILD_ENV=production compile the rest of the site uses, so QA's
// preview never reports a visit to the owner's accounts.
//
// Only vendors whose loader is a plain external script are written here.
// GA4 needs a bootstrap of its own (window.dataLayer, gtag("js"),
// gtag("config")), and that is ordinary code in
// components/site/AnalyticsTags.tsx — never script text — which loads it on
// the production build only and skips any vendor already in <head>, so nothing
// is loaded or counted twice.
//
// Every address this file writes is one of the vendors' own loaders or the
// Plausible loader named in the config; the ids and the Plausible origin are
// read from the config, never written here.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Clarity's tag script is not a plain loader: it needs Clarity's own queueing
// stub before it runs, so the page points at that same-origin stub
// (scripts/write-clarity-bootstrap.mjs), which loads the tag itself. Pointing a
// <script src> straight at https://www.clarity.ms/tag/<id> throws on every page
// load and never loads clarity.js.
const CLARITY_BOOTSTRAP = "/analytics/clarity.js";
const CLOUDFLARE_BEACON = "https://static.cloudflareinsights.com/beacon.min.js";

function escapeAttribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * The script tags for one site config's analyticsTags, each one only when its
 * key is there. Deterministic order: Clarity, Cloudflare, Plausible.
 * @param {{ clarity?: string, cloudflare?: string, plausible?: { src?: string, domain?: string } | null } | null | undefined} tags
 * @returns {{ src: string, markup: string }[]}
 */
export function analyticsScriptTags(tags) {
  const out = [];
  if (!tags) return out;

  if (typeof tags.clarity === "string" && tags.clarity) {
    const src = CLARITY_BOOTSTRAP;
    out.push({ src, markup: `<script async src="${escapeAttribute(src)}"></script>` });
  }

  if (typeof tags.cloudflare === "string" && tags.cloudflare) {
    const beacon = JSON.stringify({ token: tags.cloudflare });
    out.push({
      src: CLOUDFLARE_BEACON,
      markup: `<script defer src="${CLOUDFLARE_BEACON}" data-cf-beacon='${escapeAttribute(beacon)}'></script>`,
    });
  }

  const plausibleSrc = tags.plausible?.src;
  if (typeof plausibleSrc === "string" && plausibleSrc) {
    const domain = tags.plausible?.domain
      ? ` data-domain="${escapeAttribute(tags.plausible.domain)}"`
      : "";
    out.push({
      src: plausibleSrc,
      markup: `<script defer src="${escapeAttribute(plausibleSrc)}"${domain}></script>`,
    });
  }

  return out;
}

/**
 * Insert the tags just before the document's </head>, skipping any loader the
 * HTML already carries so a second run of the build never doubles a tag.
 * @param {string} html
 * @param {{ src: string, markup: string }[]} tags
 * @returns {{ html: string, added: number }}
 */
export function injectAnalyticsTags(html, tags) {
  const fresh = tags.filter((tag) => !html.includes(tag.src));
  if (!fresh.length) return { html, added: 0 };
  const lower = html.toLowerCase();
  const at = lower.lastIndexOf("</head>");
  if (at === -1) return { html, added: 0 };
  const block = fresh.map((tag) => `    ${tag.markup}\n`).join("");
  return { html: `${html.slice(0, at)}${block}  ${html.slice(at)}`, added: fresh.length };
}

async function collectHtmlFiles(directory, relativePath, out) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const child = relativePath ? `${relativePath}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await collectHtmlFiles(join(directory, entry.name), child, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) out.push(child);
  }
}

async function main() {
  if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") {
    console.log("inject-analytics-tags: preview build — no tags written");
    return;
  }

  let siteConfig = null;
  try {
    siteConfig = JSON.parse(await readFile(join("lib", "site-config.json"), "utf8"));
  } catch (error) {
    // Fail-open like the CSP manifest: a config this step cannot read must
    // never block a build. The client effect still loads GA4 (and anything
    // else) from the same config at run time.
    console.warn(`inject-analytics-tags: no readable site config (${error?.message ?? error})`);
    return;
  }

  const tags = analyticsScriptTags(siteConfig?.analyticsTags);
  if (!tags.length) {
    console.log("inject-analytics-tags: no analyticsTags in the config — nothing written");
    return;
  }

  const distRoot = process.argv[2] ?? "dist";
  const htmlFiles = [];
  await collectHtmlFiles(distRoot, "", htmlFiles);
  if (!htmlFiles.length) {
    console.warn(`inject-analytics-tags: no HTML under ${distRoot}`);
    return;
  }

  let pages = 0;
  for (const relative of htmlFiles) {
    const file = join(distRoot, ...relative.split("/"));
    const { html, added } = injectAnalyticsTags(await readFile(file, "utf8"), tags);
    if (!added) continue;
    await writeFile(file, html);
    pages += 1;
  }
  console.log(
    `inject-analytics-tags: ${pages} of ${htmlFiles.length} pages, ${tags.length} tags (${tags.map((tag) => tag.src).join(", ")})`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    // Fail-open: the measurement is the client effect's job when this step
    // cannot run, and a broken build must never be the cost of analytics.
    console.warn(`inject-analytics-tags: skipped (${error?.message ?? error})`);
  }
}
