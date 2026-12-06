-- The visit an event belongs to. The page keeps one random id per tab
-- (sessionStorage) and sends it with every event, so the funnel can be read as
-- one visit's path — page_view, task_start, export, checkout_started — without
-- keeping anything that names the visitor.
ALTER TABLE shipsite_events ADD COLUMN sid TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_shipsite_events_sid
  ON shipsite_events (sid, occurred_at);
