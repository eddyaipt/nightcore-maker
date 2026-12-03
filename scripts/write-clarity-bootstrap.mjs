/**
 * Clarity's tag script (https://www.clarity.ms/tag/<project id>) is not a plain
 * loader: the moment it runs it expects window.clarity to already be a
 * queueing stub, and without one it throws on every page load
 * ("Cannot read properties of undefined (reading 'v')") and never loads
 * clarity.js — the tag does nothing. The stub is the first half of Clarity's
 * own install snippet, so it is written here as a same-origin file next to the
 * injected tag: postbuild stays the single injector for the three loaders, and
 * an inline snippet would need a CSP hash that is computed before the
 * injection runs.
 *
 * Run by "postbuild" before scripts/inject-analytics-tags.mjs. Writes nothing
 * when the site config has no Clarity project id.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CONFIG = "lib/site-config.json";
const OUT_DIR = join("dist", "analytics");

/** The path the injected <script> in every page points at. */
export const CLARITY_BOOTSTRAP = "/analytics/clarity.js";

/**
 * Clarity's own stub (the first half of its install snippet), which then adds
 * the tag script itself. The project id is escaped as JS so a quoted id still
 * makes a valid file.
 * @param {string} projectId
 * @returns {string}
 */
export function clarityBootstrapSource(projectId) {
  return `/* Clarity bootstrap for project ${JSON.stringify(projectId).slice(1, -1)}: defines the
   window.clarity queue the tag script expects, then loads the tag. */
(function (c, l, a, r, i, t, y) {
  c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
  t = l.createElement(r);
  t.async = 1;
  t.src = "https://www.clarity.ms/tag/" + i;
  y = l.getElementsByTagName(r)[0];
  y.parentNode.insertBefore(t, y);
})(window, document, "clarity", "script", ${JSON.stringify(projectId)});
`;
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG, "utf8"));
  const projectId = config?.analyticsTags?.clarity;
  if (typeof projectId !== "string" || !projectId) return;
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(join(OUT_DIR, "clarity.js"), clarityBootstrapSource(projectId), "utf8");
  console.log(`write-clarity-bootstrap: ${CLARITY_BOOTSTRAP} for ${projectId}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
