# ADR-0011: Challenges lassen sich vorschlagen, live setzt sie, wer starten darf

Status: **Vorgeschlagen** · 2026-12-27

## Kontext

In Gruppen, in denen nur Admins Challenges starten, konnten die anderen nichts beitragen. Gewünscht ist ein Weg, eine Challenge für eine Zeit vorzuschlagen, zum Beispiel „Komplimente im Februar“, und zu sehen, wer dafür ist.

## Entscheidung

Jedes Mitglied kann eine Challenge für eine Zeit vorschlagen. Alle Mitglieder können mit einem Daumen dafür stimmen und die Stimme zurücknehmen. Die Stimmen entscheiden nichts von selbst: Zur Challenge wird ein Vorschlag erst, wenn jemand ihn startet, der in der Gruppe Challenges starten darf. Zurückziehen darf, wer vorgeschlagen hat oder starten darf.

## Konsequenzen

- Zwei neue Tabellen (`suggestions`, `suggestion_votes`), die Migration ergänzt nur. An Challenges und Einträgen ändert sich nichts.
- Ein Vorschlag steht in jedem Zeitraum, den er berührt. Ist seine Zeit vorbei, wird er nicht mehr gezeigt. Wird er verspätet gestartet, läuft die Challenge von dem Tag bis zum vorgeschlagenen Ende.
- Gezählt werden nur Stimmen von Leuten, die noch in der Gruppe sind. Pro Gruppe gibt es höchstens 20 offene Vorschläge.
- Der Daumen ist bewusst kein Haken, damit eine Stimme nicht mit dem Abhaken eines Tages verwechselt wird.
- Offen: ob Vorschläge und Stimmen eine Mitteilung auslösen. Bisher nicht.

## Alternativen

- Automatisch starten ab einer Zahl von Stimmen: nimmt den Admins die Entscheidung, die sie in solchen Gruppen bewusst haben.
- Vorschläge als Challenges mit einem Zustand: jede bestehende Abfrage müsste den Zustand ausschließen, ein Fehler dort zeigte Vorschläge als laufend.
