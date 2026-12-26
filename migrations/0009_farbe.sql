-- Farbe der Challenge (0 bis 5), beim Anlegen vergeben und dann fest. Ohne Wert (ältere Challenges) leitet die Oberfläche sie aus der Kennung ab.
ALTER TABLE challenges ADD COLUMN color INTEGER;
