-- Erinnerung am Abend: merkt, für welche Gruppe an welchem Tag schon erinnert wurde, damit es bei einmal bleibt
CREATE TABLE evening_reminders(
  group_id TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY(group_id, day)
);
