-- Anstupsen mit eigenem Text: Wer den Text einer Meldung selbst geschrieben hat, steht dabei. Löscht die Person ihr Konto, geht der Text mit.
-- Leer bei allem, was die App selbst formuliert.
ALTER TABLE notifications ADD COLUMN author TEXT;
ALTER TABLE held_notifications ADD COLUMN author TEXT;
