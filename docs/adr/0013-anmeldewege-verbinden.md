# ADR-0013: Weitere Anmeldewege verbindet man angemeldet, eine gleiche Adresse allein reicht nur beim Anbieter selbst

Status: **Vorgeschlagen** · 2026-12-27 · Issue [#14](https://github.com/trashures/discipals/issues/14)

## Kontext

Alle Apps sollen dieselben vier Wege haben: Google, Apple, Code per E-Mail und Passkey. Bisher hingen Google und Apple sich an jedes Konto mit derselben bestätigten Adresse. Google selbst rät davon ab, sich bei fremden Adressen darauf zu verlassen: Die Adresse war einmal bestätigt, kann inzwischen aber jemand anderem gehören. Apple kann Adressen außerdem verbergen, dann entstünde ein zweites Konto.

## Entscheidung

Ein Konto hat beliebige der vier Wege, verbunden und getrennt wird im Profil. Von selbst verbindet sich ein Weg nur, wenn der Anbieter für die Adresse geradesteht (Gmail und Google Workspace, Adressen von Apple). Sonst meldet man sich erst mit dem Code aus der Mail an. Diese Dateien sind die Vorlage für die Anmeldung in Symptide und Unslip.

## Konsequenzen

- Verbinden, Trennen und das Anlegen eines Passkeys gehen nur in den ersten zehn Minuten nach einer Anmeldung. Danach muss man sich einmal neu anmelden.
- Der letzte Weg lässt sich nicht trennen. Ein Passkey zählt dabei nicht, sonst wäre mit dem Gerät auch das Konto weg.
- Konten werden nie zusammengelegt. Gehört ein Weg schon zu einem anderen Konto, bleibt er dort.
- Wer sich zuerst mit Google und einer fremden Adresse anmeldet und später mit dem Code an dieselbe Adresse, bekommt zwei Konten, wenn die Adresse nicht vorher im Profil verbunden wurde.

## Alternativen

- Bei gleicher Adresse immer verbinden: bequemer, aber wer eine alte Adresse übernimmt, käme in ein fremdes Konto.
- Ein gemeinsamer Login-Dienst für alle Apps: Er wüsste, wer welche App nutzt, und sein Ausfall träfe alle.
