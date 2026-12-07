-- Owner, 2026-12-07 (order ORD_5EVhxeMfZUjSgnLm8NKCNL): a paid Waffo order
-- whose delivery carried no usable externalId (plan|account|nonce) could not
-- be matched to an account, so the buyer stayed on Free. Every verified Waffo
-- event is stored here keyed by its order id; a session fetch for an account
-- whose id or buyer email matches a stored paid event grants the entitlement.
CREATE TABLE IF NOT EXISTS waffo_payment_events (
  id TEXT PRIMARY KEY,
  order_ref TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL DEFAULT '',
  tier_id TEXT NOT NULL DEFAULT '',
  account_id TEXT,
  buyer_email TEXT,
  amount_usd REAL,
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'other',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_waffo_payment_events_account
  ON waffo_payment_events (account_id, status);
CREATE INDEX IF NOT EXISTS idx_waffo_payment_events_email
  ON waffo_payment_events (buyer_email, status);
