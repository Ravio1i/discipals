# ADR-0012: Eine Challenge lässt sich nachträglich ändern, die neue Zahl gilt für die ganze Challenge

Status: **Vorgeschlagen** · 2026-12-27

## Kontext

Eine Challenge ließ sich nach dem Anlegen nur beenden oder löschen. Ein Tippfehler im Namen oder eine zu hoch gegriffene Zahl ließen sich nicht korrigieren. Gewünscht ist ein Stift am Namen der Challenge, der umbenennen und verändern erlaubt, mit Löschen im selben Dialog.

## Entscheidung

Wer die Gruppe bearbeiten darf, kann an einer kommenden oder laufenden Challenge Name, Zahl, Zuwachs, Einheit, Foto-Pflicht und Necken ändern. Die Challenge speichert weiter nur einen Stand: Die neue Zahl gilt für die ganze Challenge. Abgehakte Tage bleiben abgehakt und Serien ändern sich nicht, nur die Zahl von heute und der kommenden Tage rechnet sich neu.

Die Art (etwas tun oder etwas lassen) lässt sich nur ändern, solange die Challenge nicht begonnen hat. Zeitraum und Farbe bleiben. Eine beendete Challenge lässt sich nicht mehr ändern.

## Konsequenzen

- Keine Migration, kein Verlauf der Änderungen. Welche Zahl an einem vergangenen Tag galt, ist nach einer Änderung nicht mehr zu sehen. Die Einträge speichern keine Zahl, an ihnen ändert sich nichts.
- Wird die Foto-Pflicht eingeschaltet, bleiben Tage ohne Foto abgehakt.
- Mit neuem Namen gilt die Challenge nicht mehr als die aus dem Pool. Derselbe Name darf in der Zeit nicht an einer anderen Challenge der Gruppe hängen.
- Die anderen in der Gruppe bekommen keine Mitteilung über die Änderung.
- Offen: den Zeitraum einer Challenge nachträglich ändern.

## Alternativen

- Neue Werte erst ab dem nächsten Tag, mit einem Verlauf der Stände: bildet ab, was an jedem Tag galt, braucht aber eine neue Tabelle und macht jede Rechnung mit Zahlen vom Tag abhängig. Für eine Korrektur unter Freunden zu viel.
- Ändern nur vor dem Start: löst den häufigsten Fall nicht, dass der Fehler erst im Lauf auffällt.
