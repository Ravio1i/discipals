# ADR-0015: Wer sein Konto löscht, nimmt alle seine Einträge und Fotos mit

Status: **Vorgeschlagen** · 2026-12-28 · Issue #11

## Kontext

Bevor sich neue Leute anmelden können, muss jede Person ihr Konto selbst löschen können (#11). Bisher ging nur Abmelden und das Verlassen einer Gruppe. Beim Verlassen bleiben die Einträge und Fotos der Person in der Gruppe stehen, damit Kalender und Serien der anderen stimmen. Für das Löschen des Kontos reicht das nicht: Wer geht, will nichts von sich zurücklassen.

## Entscheidung

„Konto löschen“ im Profil entfernt die Person aus allen Tabellen und ihre Fotos aus dem Speicher, auch die Einträge in Gruppen, die weiterlaufen, und in Gruppen, die sie früher verlassen hat. Jede Gruppe wird dabei verlassen wie von Hand: Geht die einzige Admin, rückt nach, wer am längsten dabei ist. Geht die letzte Person, verschwindet die Gruppe ganz. Der Server verlangt dafür eine frische Anmeldung, wie bei allem, was den Zugang betrifft.

## Konsequenzen

- Im Kalender einer Gruppe fehlen danach die Tage der gelöschten Person. Die Einträge und Serien der anderen ändern sich nicht.
- Vorschläge und Stimmen der Person gehen mit. Eine Challenge, die sie gestartet hat, bleibt: Sie gehört der Gruppe.
- Es gibt kein Zurück und keine Frist zum Überlegen. Davor schützen zwei Tipps und die frische Anmeldung.
- Kopien in Sicherungen der Datenbank laufen mit deren Frist aus. Die Frist steht noch nicht fest und gehört in die Datenschutzerklärung (#11).
- „Gruppe verlassen“ bleibt, wie es ist: Dort bleiben die Einträge stehen.

## Alternativen

- Einträge in den Gruppen stehen lassen und nur den Namen entfernen: hält die Kalender der anderen vollständig, aber Kommentare und Fotos sind Daten der Person und blieben liegen.
- Löschen erst nach einer Frist von einigen Tagen: schützt vor einem Versehen, braucht aber einen weiteren Zustand des Kontos und einen Lauf, der später löscht. Lässt sich nachziehen, wenn es jemand braucht.
