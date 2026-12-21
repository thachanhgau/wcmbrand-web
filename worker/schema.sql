-- VIP RSVP for /cotmoc6000. One row per phone: re-submitting updates the answer.
CREATE TABLE IF NOT EXISTS rsvp_cotmoc6000 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  attending INTEGER NOT NULL CHECK (attending IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
