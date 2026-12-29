-- Text-Pflicht: Wer abhakt, muss etwas dazu schreiben. Schon vorhandene Einträge ohne Text bleiben gültig.
ALTER TABLE challenges ADD COLUMN needs_text INTEGER NOT NULL DEFAULT 0;
