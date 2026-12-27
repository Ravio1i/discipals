-- Bild der Gruppe: Schlüssel im Fotospeicher, ohne Wert hat die Gruppe keins. Das Bild selbst liegt nie in der Datenbank.
ALTER TABLE groups ADD COLUMN image_key TEXT;
