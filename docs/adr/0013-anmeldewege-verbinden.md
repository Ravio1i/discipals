# ADR-0013: Dieselbe bestätigte Adresse führt immer zum selben Konto

Status: **Vorgeschlagen** · 2026-12-27 · Issue [#14](https://github.com/trashures/discipals/issues/14)

## Kontext

Alle Apps sollen dieselben vier Wege haben: Google, Apple, Code per E-Mail und Passkey. Wer schon ein Konto hat und einen anderen Weg nimmt, soll in diesem Konto landen. Eine erste Fassung verlangte dafür bei fremden Adressen erst den Code aus der Mail. Beim Ausprobieren stand man damit vor einer Fehlermeldung.

## Entscheidung

Meldet Google oder Apple eine Adresse als bestätigt, hängt sich der neue Weg von selbst an das Konto mit dieser Adresse. Das gilt in jeder Reihenfolge und auch für den Code per E-Mail. Im Profil lassen sich weitere Wege verbinden und trennen. Diese Dateien sind die Vorlage für die Anmeldung in Symptide und Unslip.

## Konsequenzen

- Meldet der Anbieter die Adresse nicht als bestätigt, wird nichts verbunden, es entsteht ein neues Konto. Sonst käme man mit einer nur behaupteten Adresse in ein fremdes Konto.
- Wer bei Apple „E-Mail verbergen“ wählt, bekommt eine andere Adresse und damit ein neues Konto. Dagegen hilft, sich erst wie gewohnt anzumelden und Apple im Profil zu verbinden.
- Google war bei fremden Adressen (weder Gmail noch Workspace) nur einmal dabei, als sie bestätigt wurden, und [rät deshalb davon ab](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), sich darauf zu verlassen. Bleibt das Restrisiko: Wer ein Google-Konto auf eine alte, inzwischen neu vergebene Adresse hat, käme in das Konto der neuen Person.
- Zwei Konten, die es schon gibt, werden nicht zusammengelegt. Gehört ein Weg zu einem anderen Konto, bleibt er dort.
- Verbinden, Trennen und das Anlegen eines Passkeys gehen im Profil nur in den ersten zehn Minuten nach einer Anmeldung.
- Der letzte Weg lässt sich nicht trennen. Ein Passkey zählt dabei nicht, sonst wäre mit dem Gerät auch das Konto weg.

## Alternativen

- Bei fremden Adressen erst den Code aus der Mail verlangen: schließt das Restrisiko, hält aber fast alle auf, die ihre Adresse ganz normal nutzen.
- Ein gemeinsamer Login-Dienst für alle Apps: Er wüsste, wer welche App nutzt, und sein Ausfall träfe alle.
