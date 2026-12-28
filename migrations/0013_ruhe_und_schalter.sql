-- Mitteilungen: drei Schalter je Person (jemand hakt ab, Anstupsen, Erinnerung am Abend), alle zuerst an.
ALTER TABLE users ADD COLUMN push_checkin INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN push_tease INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN push_evening INTEGER NOT NULL DEFAULT 1;
-- Nachtruhe: was zwischen 22 und 7 Uhr anfällt, wartet hier und geht um 7 Uhr als eine Meldung raus.
-- art ist checkin oder tease: um 7 Uhr zählt der Schalter, wie er dann steht.
CREATE TABLE held_notifications(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL,
  challenge_id TEXT NOT NULL,
  art TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX held_notifications_group ON held_notifications(group_id, created_at);
