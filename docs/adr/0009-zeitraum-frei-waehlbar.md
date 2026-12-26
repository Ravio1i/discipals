# ADR-0009: Eine Challenge kann auch an frei gewählten Tagen laufen

Status: **Vorgeschlagen** · 2026-12-26

## Kontext

Nach ADR-0006 bot die Oberfläche für eine neue Challenge nur den laufenden und den nächsten Zeitraum der Gruppe an. Beim Planen reichte das nicht: Gewünscht sind Monate weiter im Voraus und Challenges mit eigener Länge, zum Beispiel zwei Wochen.

## Entscheidung

Der Rhythmus der Gruppe bleibt die Vorgabe. Zur Wahl stehen der laufende und die nächsten zwölf Zeiträume. Daneben gibt es „Eigene Tage“: erster und letzter Tag auf einem Monatsblatt, höchstens ein Jahr lang und ein Jahr voraus. Jede Wahl legt genau eine Challenge an. Eine Challenge, die über die Grenze eines Zeitraums läuft, steht in der Gruppe in jedem Zeitraum, den sie berührt.

## Konsequenzen

- Keine Migration: Gespeichert bleiben Starttag und Dauer, bestehende Challenges und Einträge ändern sich nicht.
- Ergänzt ADR-0006 in dem Punkt „Die Oberfläche bietet nur noch Zeiträume an“ und beantwortet dort „Challenges über mehrere Zeiträume“.
- Der Hinweis „… ist noch leer“ richtet sich weiter nach dem letzten geplanten Tag, egal wie die Challenge angelegt wurde.
- Offen: dieselbe Challenge in einem Schritt für mehrere Monate anlegen.

## Alternativen

- Mehrere Monate auf einmal ankreuzen: unklar, ob daraus eine lange oder je Monat eine Challenge wird. Eine lange geht über „Eigene Tage“.
- Nur Starttag und Dauer als Felder: weniger Platz, aber ohne Kalender sieht man Wochentage und Monatsgrenzen nicht.
