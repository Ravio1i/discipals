-- Rhythmus der Gruppe: Challenges laufen pro Zeitraum. 'month' ist der Kalendermonat, 'days' ein Abschnitt fester Länge,
-- gezählt ab period_anchor. Bestehende Gruppen laufen monatlich, bestehende Challenges behalten Starttag und Dauer.
ALTER TABLE groups ADD COLUMN period TEXT NOT NULL DEFAULT 'month';
ALTER TABLE groups ADD COLUMN period_days INTEGER NOT NULL DEFAULT 14;
ALTER TABLE groups ADD COLUMN period_anchor TEXT NOT NULL DEFAULT '2026-01-05';
