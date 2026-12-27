-- Vorschläge: Jemand schlägt eine Challenge für eine Zeit vor, die anderen stimmen dafür, wer Challenges starten darf, macht sie daraus.
-- spec ist die geprüfte Eingabe der Challenge als JSON (Vorlage oder eigene Angaben), so wie sie beim Starten gebraucht wird.
CREATE TABLE suggestions(
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'streak',
  start_day TEXT NOT NULL,
  days INTEGER NOT NULL,
  spec TEXT NOT NULL
);
CREATE INDEX suggestions_group ON suggestions(group_id, start_day);
-- Eine Stimme pro Person und Vorschlag
CREATE TABLE suggestion_votes(
  suggestion_id TEXT NOT NULL REFERENCES suggestions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(suggestion_id, user_id)
);
