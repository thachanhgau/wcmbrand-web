-- VIP RSVP for /cotmoc6000. One row per phone: re-submitting updates the answer, at most
-- MAX_UPDATES (worker/index.js) times. Existing databases get update_count from deploy.sh.
CREATE TABLE IF NOT EXISTS rsvp_cotmoc6000 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  attending INTEGER NOT NULL CHECK (attending IN (0, 1)),
  update_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
