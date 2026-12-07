-- Owner, 2026-12-07: a session whose purchase was written but whose entitlement
-- did not verify afterwards. A pending row is retried by the next webhook for
-- the same account; a row never sits here silently.
CREATE TABLE IF NOT EXISTS payment_reconciliations (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  provider_ref TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_reconciliations_account
  ON payment_reconciliations (account_id, status);
