# ADR-0018: Beim Anstupsen kann man etwas Eigenes schreiben, sehen kann es nur die angestupste Person

Status: **Vorgeschlagen** · 2026-12-31

## Kontext

Bisher schickt ein Stups einen zufälligen Spruch der App. Gewünscht sind ein eigener Text, Textbausteine zum Antippen und Smileys. Damit schreibt zum ersten Mal eine Person einer anderen direkt etwas, das ist ein persönlicher Inhalt.

## Entscheidung

Der Text ist freiwillig und höchstens 120 Zeichen lang, ohne ihn kommt wie bisher ein Spruch. Er steht nur in der Mitteilung an die angestupste Person und verschwindet mit ihr nach höchstens zwei Tagen. Der Push bleibt leer, das Gerät holt den Text selbst ab.

## Konsequenzen

- Es bleibt bei einem Stups je Person, Challenge und Tag. Ein Chat entsteht so nicht.
- An der Meldung steht, wer den Text geschrieben hat. Löscht die Person ihr Konto, geht er sofort mit.
- Wer nach Mitternacht schreibt, dessen Text kommt um 7 Uhr als eigene Meldung und nicht versteckt in „und 2 weitere Meldungen“.
- Zwischen 22 Uhr und Mitternacht Geschriebenes kommt wie jeder Stups nicht mehr an: Um 7 Uhr ist der Tag vorbei, um den es ging.
- Wer keine Mitteilungen eingeschaltet hat, liest den Text nirgends.
- Die App prüft nicht, was jemand schreibt. Wer nicht angestupst werden will, schaltet es im Profil ab.

## Alternativen

- Nur feste Textbausteine: kein freier Text, aber auch nichts Persönliches.
- Text für die ganze Gruppe sichtbar: Dafür gibt es den Kommentar beim Abhaken.
