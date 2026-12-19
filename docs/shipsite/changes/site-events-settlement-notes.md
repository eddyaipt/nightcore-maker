# site_events settlement notes (prj_b2b04a4d-778)

## What ships

- `worker.mjs` serves `POST /api/_site/events` itself, before the API and asset
  fallthrough. Rows go to `shipsite_events` (migration 0004) through the `DB`
  binding with the fixed project from `SHIPSITE_PROJECT_ID` (prj_b2b04a4d-778).
- Probe marking: `x-shipsite-probe: 1`, `x-shipsite-qa-visit`, or an automation
  signal in the user agent set `props.probe = 1`.
- Entrances keep only `entrance`, the referrer **host**, and the allowlisted
  `utm_source` / `utm_medium` / `utm_campaign` plus Shipsite's placement-only
  `utm_content`, each a short validated label. No raw URLs, query strings or
  visitor identifiers are stored. `sid` is kept only as a 16-hex visit id as
  the page sent it (aggregate mode sends none).
- DNT / GPC browsers are dropped server-side (probe traffic excepted), matching
  the aggregate-mode privacy promise.
- Browser-sent `trial_task` (and every other server-only name: purchase,
  refund, first_paid_use, checkout_started, checkout_completed, checkout_expired,
  payment_failed, paid_task, checkout_error) is refused with 400 and no row.

## Server-only trial_task

`backend/trial-task.mjs` implements the deterministic id (`evs_` + first 16
lowercase hex of SHA-256 over `["trial_task", projectId, stableJobId]`) and a
single `INSERT OR IGNORE` row per logical job with `access`, `outcome`,
`cost_micros`, `allowance`, `hit` and `covered_from` (unknowns null).

**Gap, recorded honestly:** this site renders entirely in the visitor's browser
— there are no server jobs, no entitlement reservations and no ledger debits to
settle. No code path calls `settleTrialTask` today, so **no trial_task rows are
written and none were invented**. The helper is ready for the first real server
job; when one exists it must pass only actual settlement evidence and exclude
owner, sample, probe and test accounts before calling. Isolated mocked fixtures
for free, paid, failure and replay settlement exercise the helper without any
live call; `covered_from` is set only when continuous complete measurement
begins.
