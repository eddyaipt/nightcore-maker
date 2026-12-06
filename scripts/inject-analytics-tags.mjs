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
// GA4 is written here too: its loader plus the vendor's own bootstrap
// (window.dataLayer, gtag("js"), gtag("config")) as one inline script, so the
// document carries the measurement without waiting for hydration.
// components/site/AnalyticsTags.tsx still owns the same loader as a run-time
// fallback on the production build, and skips any vendor already in <head>,
// so nothing is loaded or counted twice.
//
// Every address this file writes is one of the vendors' own loaders or the
// Plausible loader named in the config; the ids and the Plausible origin are
// read from the config, never written here.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CLARITY_LOADER = "https://www.clarity.ms/tag/";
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
 * key is there. Deterministic order: GA4, Clarity, Cloudflare, Plausible.
 * @param {{ ga4?: string, clarity?: string, cloudflare?: string, plausible?: { src?: string, domain?: string } | null } | null | undefined} tags
 * @returns {{ src: string, markup: string }[]}
 */
export function analyticsScriptTags(tags) {
  const out = [];
  if (!tags) return out;

  if (typeof tags.ga4 === "string" && tags.ga4) {
    // The id goes into the vendor's own bootstrap, so nothing that could break
    // out of a script or attribute survives it.
    const ga4Id = tags.ga4.replaceAll(/["'<>\\]/g, "");
    const src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
    const bootstrap =
      `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}` +
      `gtag("js",new Date());gtag("config","${ga4Id}");`;
    out.push({
      src,
      markup: `<script>${bootstrap}</script>\n    <script async src="${escapeAttribute(src)}"></script>`,
    });
  }

  if (typeof tags.clarity === "string" && tags.clarity) {
    const src = CLARITY_LOADER + encodeURIComponent(tags.clarity);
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
