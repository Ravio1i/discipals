-- Eigene Erinnerung: zu welchen Stunden (Zeit der Gruppe) jemand erinnert werden will, bis zu drei am Tag, z. B. '8,20'.
-- An und aus bleibt der Schalter push_evening. Wer nichts ändert, wird wie bisher um 20 Uhr erinnert.
ALTER TABLE users ADD COLUMN reminder_hours TEXT NOT NULL DEFAULT '20';
