# ADR-0016: Der Einladungslink zeigt vor der Anmeldung die Gruppe, aber keine Person

Status: **Vorgeschlagen** · 2026-12-28 · Issue #54

## Kontext

Wer einen Einladungslink öffnet, sah bisher nur „Du bist eingeladen“ und sollte sich zuerst anmelden. Wer die App nicht kennt, erfuhr weder, um welche Gruppe es geht, noch was die App macht (#54). Eine Vorschau vor der Anmeldung heißt aber: Der Server gibt etwas heraus, ohne zu wissen, wer fragt. Der Einladungscode wird damit vom Schlüssel zum Beitreten auch zum Schlüssel zum Lesen.

## Entscheidung

`POST /api/invite` mit dem Code im Körper antwortet ohne Anmeldung mit genau fünf Angaben: Name der Gruppe, Zahl der Mitglieder und von der laufenden Challenge Titel, Tag und Länge (dazu Art und Farbe für den kleinen Ring). Nie, wer Mitglied ist, nie Kennungen, Einträge, Kommentare, Fotos oder das Gruppenbild. Die Seite der Einladung zeigt das zusammen mit einem Satz zur Regel.

## Konsequenzen

- Wer den Link hat, liest Gruppenname, Größe und Titel der Challenge, auch ohne Konto. Bisher brauchte es dafür ein Konto und den Beitritt, den die Gruppe in ihrer Liste sieht. Das Lesen sieht jetzt niemand.
- Gruppenname und Titel schreiben die Mitglieder selbst. Steht dort ein Name oder etwas Persönliches, steht es auch in der Vorschau. Die Datenschutzerklärung sagt das.
- Der Code steht im Körper der Anfrage, nicht in der Adresse: Adressen landen in den Protokollen von Cloudflare, Körper nicht. Darum ist es ein POST, obwohl nichts geschrieben wird, und er geht nur aus der App (Prüfung der Herkunft).
- Die Seite fragt nach 30 Sekunden beim nächsten Öffnen neu. Nur die Antwort `invite_not_found` heißt „gilt nicht mehr“.
- Der Code hat zehn Zeichen aus 31, raten lohnt nicht. „Neuer Link“ in der Gruppe macht den alten auch für die Vorschau sofort ungültig.
- Eine Grenze für Anfragen je Adresse gibt es für diese Vorschau nicht. Kommt sie für die anderen offenen Adressen, gehört diese dazu.
- Jede weitere Angabe in der Vorschau ist eine neue Entscheidung. Ein Test hält die Liste der Felder fest.

## Alternativen

- Vorschau erst nach der Anmeldung: gibt nichts ohne Konto heraus, löst aber das Problem nicht. Die Frage „Wozu soll ich mich hier anmelden?“ stellt sich vorher.
- Auch zeigen, wer einlädt oder wer dabei ist: wirkt persönlicher, gibt aber Namen an jeden mit dem Link. Der Link landet in Chats und wird weitergereicht.
- Eigener Lesecode neben dem Einladungscode: trennt Lesen und Beitreten, aber wer beitreten kann, liest danach ohnehin mehr. Zwei Codes machen es nur schwerer zu erklären.
