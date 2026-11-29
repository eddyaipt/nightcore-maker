CREATE TABLE IF NOT EXISTS nightcore_setups (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  name TEXT NOT NULL,
  rate REAL NOT NULL,
  semitones REAL NOT NULL,
  treble INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nightcore_setups_account ON nightcore_setups (account_id, created_at);
