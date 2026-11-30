-- The site's own funnel record: one row per event the pages report
-- (page_view with its entrance flag, task_start, task_complete, export).
-- Rows are kept 90 days; the route prunes older ones as it writes.

CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at
  ON shipsite_events (occurred_at);

CREATE INDEX IF NOT EXISTS idx_shipsite_events_name
  ON shipsite_events (name, occurred_at);

-- A visitor sends a bounded number of events; this is the window's tally.
CREATE TABLE IF NOT EXISTS shipsite_event_rate (
  visitor_key TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shipsite_event_rate_visitor
  ON shipsite_event_rate (visitor_key, at);
