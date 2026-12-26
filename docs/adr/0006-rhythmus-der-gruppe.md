# ADR-0006: Der Rhythmus der Gruppe gibt den Zeitraum einer Challenge vor

Status: **Vorgeschlagen** · 2026-12-26

## Kontext

Bisher hing eine Challenge nur an ihrem Starttag und lief von dort eine feste Zahl an Tagen, auch über das Monatsende hinaus. Beim Ausprobieren war das nicht zu verstehen: Gedacht wird in Runden, meist „die Challenge für diesen Monat“. Wer am 26. startet, erwartet das Ende am Monatsende und im nächsten Monat eine neue Runde.

## Entscheidung

Jede Gruppe hat einen Rhythmus: monatlich (Vorgabe) oder Abschnitte fester Länge, zum Beispiel alle 14 Tage. Eine neue Challenge gehört zu einem Zeitraum der Gruppe. Im laufenden Zeitraum geht sie von heute bis zu dessen Ende, im nächsten über den ganzen Zeitraum. Den Rhythmus legt man beim Anlegen der Gruppe fest, Admins ändern ihn später, die Änderung gilt ab dem nächsten Zeitraum.

## Konsequenzen

- Gespeichert bleibt pro Challenge Starttag und Dauer. Bestehende Challenges und Einträge ändern sich nicht, die Migration ergänzt nur drei Spalten an der Gruppe.
- Eine Challenge, die mitten im Zeitraum startet, ist kürzer. Die steigende Zahl beginnt trotzdem bei ihrem ersten Tag.
- Abschnitte fester Länge zählen ab einem Anker (Tag des Anlegens oder Beginn nach einer Änderung). Nach einer Änderung kann der Übergangszeitraum kürzer oder länger wirken als gewohnt.
- Die Schnittstelle nimmt weiter Starttag und Dauer an. Die Oberfläche bietet nur noch Zeiträume an.
- Offen: Challenges über mehrere Zeiträume und Gruppen in anderen Zeitzonen als der voreingestellten.

## Alternativen

- Weiter nur Starttag und Dauer: flexibel, aber niemand weiß ohne Nachrechnen, wann eine Runde endet und die nächste beginnt.
- Nur Kalendermonate: am einfachsten, schließt aber Gruppen aus, die wöchentlich oder alle zwei Wochen wechseln wollen.
