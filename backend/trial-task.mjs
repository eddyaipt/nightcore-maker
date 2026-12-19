/**
 * Server-only trial_task settlement (owner-accounts.md, "Events"). One row per
 * logical server job, written by the Worker's own code only — never by a
 * browser. POST /api/_site/events refuses the name from a browser.
 *
 * Id: "evs_" + the first 16 lowercase hex characters of the SHA-256 of the
 * UTF-8 JSON array ["trial_task", projectId, stableJobId], so a callback retry
 * of the same logical job maps to the same row and INSERT OR IGNORE keeps it
 * single. The caller must pass only trustworthy settlement evidence — the
 * actual entitlement reserved including packs, the actual total cost in USD
 * millionths including retries, the plan's free allowance per 30 days, and
 * whether that allowance was reached. Unknown fields stay null and are never
 * inferred from a lane, a page claim, a price or the current plan. Owner,
 * sample, probe and test accounts are excluded by the caller before it
 * invokes this helper. covered_from is an ISO time only since continuous,
 * complete measurement under this policy. With no trustworthy evidence the
 * caller records the gap and writes nothing.
 */

export async function trialTaskEventId(projectId, stableJobId) {
  const payload = new TextEncoder().encode(
    JSON.stringify(["trial_task", String(projectId || ""), String(stableJobId || "")]),
  );
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", payload));
  const hex = Array.from(digest.slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return "evs_" + hex;
}

/**
 * Write one trial_task receipt for one logical job. Returns
 * { written: true } when this call stored the row and { written: false,
 * duplicate: true } when a retry hit the same deterministic id.
 */
export async function settleTrialTask(
  env,
  {
    projectId,
    stableJobId,
    access, // "free" | "paid" — from the actual entitlement reserved incl. packs
    outcome, // "ok" only for a usable delivery, else "error"
    costMicros, // actual total USD millionths incl. retries
    allowance, // the plan's free limit per 30 days
    hit, // 1 once per account reaching the allowance, else 0
    coveredFrom, // ISO time, only since continuous complete measurement
    path = "/",
  } = {},
) {
  if (!env?.DB) return { written: false, reason: "db_unavailable" };
  if (!projectId || !stableJobId) return { written: false, reason: "missing_job" };
  const props = {
    access: access === "free" || access === "paid" ? access : null,
    outcome: outcome === "ok" || outcome === "error" ? outcome : null,
    cost_micros: Number.isFinite(costMicros) ? Math.round(costMicros) : null,
    allowance: Number.isFinite(allowance) ? Math.round(allowance) : null,
    hit: hit === 1 ? 1 : hit === 0 ? 0 : null,
    covered_from:
      typeof coveredFrom === "string" && !Number.isNaN(Date.parse(coveredFrom))
        ? coveredFrom
        : null,
  };
  const id = await trialTaskEventId(projectId, stableJobId);
  try {
    const result = await env.DB.prepare(
      "INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(id, "trial_task", String(path || "/").slice(0, 200), JSON.stringify(props), new Date().toISOString())
      .run();
    return { written: Boolean(result?.meta?.changes), duplicate: !result?.meta?.changes, id };
  } catch (error) {
    console.error("trial_task settlement failed", String(error));
    return { written: false, reason: "insert_failed" };
  }
}
