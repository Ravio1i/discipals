# Discipals

[![Lizenz: AGPL-3.0](https://img.shields.io/badge/Lizenz-AGPL--3.0-blue)](LICENSE) [![Sponsern](https://img.shields.io/badge/Sponsern-GitHub-ea4aaa)](https://github.com/sponsors/Ravio1i)

*Challenges with friends: groups, streaks and cheeky reminders. An installable web app on Cloudflare Workers, in German.*

Challenges mit Freunden: eine Gruppe, ein Zeitraum (meist ein Monat), jeden Tag abhaken. Mit Streaks, Fotos und frechen Erinnerungen.

## Stand

Der Kern läuft lokal: Gruppe anlegen, per Link beitreten, Challenge aus dem Pool starten, abhaken mit Kommentar oder Foto, zurücknehmen, mehrere Gruppen auf der Heute-Seite, Fotos der Gruppe, der Streak-Kalender im Profil, der Monatskalender jeder Gruppe (ich oder alle), Challenges mit eigenen Angaben, Gruppen verwalten wie in einer Chat-Gruppe (Admins, Leute entfernen, einstellen, wer einladen und bearbeiten darf, umbenennen, neuer Einladungslink, verlassen, Challenge beenden; Einträge bleiben, wenn jemand geht), eine Startseite für Besucher ohne Anmeldung, die Anmeldung (E-Mail-Code, Passkey, Google, Apple) und Erinnerungen per Web Push mit Necken, dazu um 20 Uhr eine Erinnerung an alle, denen noch etwas fehlt (Cron, stündlich). Google, Apple und der Mailversand sind nur gegen nachgebaute Anbieter getestet, noch nie gegen die echten. Ohne Anmeldung zeigt die App Beispieldaten.

- `src/worker.js`: die API unter `/api/`, Sitzung per Cookie, Schreiben nur von der eigenen Seite
- `src/anmeldung.js`: Anmeldung per E-Mail-Code (sechs Ziffern, zehn Minuten, fünf Versuche, Grenzen je Adresse und IP) und Sitzungen
- `src/passkey.js`, `src/oidc.js`: Passkey sowie Google und Apple
- `src/push.js`: Web Push. Hakt jemand ab, bekommen alle, die noch fehlen, einen Spruch; dazu Anstupsen einmal pro Person und Tag. Der Push ist leer, den Text holt sich das Gerät selbst ab
- `src/kern.js`: Gruppen, Einladungen, Challenges, Abhaken und die Heute-Seite
- `src/tage.js`: Rechnen mit Tagen: Ziel des Tages, Serie, Rekord, Stufen für den Streak-Kalender
- `src/pool.js`: fertige Challenges zum Aussuchen
- `migrations/`: Datenbankschema (D1). Alles hängt an einer Gruppe, damit sich die Datenbank später aufteilen lässt
- `public/`: die installierbare Web-App ohne Build-Schritt
- `test/`: Tests mit `node --test` gegen eine echte SQLite-Datenbank im Speicher

## Lokal starten

```bash
npm ci
npm run migrate:local
printf 'MAIL_MODE=log\nAUTH_SECRET=%s\n' "$(openssl rand -hex 32)" > .dev.vars   # lokal steht der Anmeldecode gleich im Formular
npm run dev        # http://localhost:8787
npm test
```

## Versionen und Deployments

| Umgebung | Adresse | Was dort läuft |
|---|---|---|
| dev | https://dev.discipals.app | jeder Merge auf `main`, sofort |
| prod | https://discipals.app | nur Versionen `vX.Y.Z` |

- Gearbeitet wird auf Branches, nach `main` geht es per Pull Request mit Squash-Merge. Der Titel ist ein Conventional Commit, daraus entsteht die Version: `feat:` hebt die mittlere Stelle an, `fix:` die letzte, `docs:`, `chore:`, `infra:` und die übrigen keine. Bis 1.0 hebt auch ein Bruch (`feat!:`) nur die mittlere an.
- Release: Actions > `release` > Run workflow. Das setzt den Tag und schreibt die Release-Notizen. Mit `dry_run` zeigt es nur die nächste Version.
- Auf Produktion geht ein Release erst, wenn die Repo-Variable `PROD_ENABLED` auf `true` steht.
- Zurückrollen: Actions > `deploy` > `prod` mit einer älteren Version. Die Datenbank geht dabei nicht zurück, Migrationen dürfen deshalb nur ergänzen.
- Welche Version läuft, steht unter `/version.json`.

### Einrichtung

Dev und Produktion haben eigene Worker, Datenbanken und Geheimnisse, alles mit EU-Vorgabe im Cloudflare-Konto "discipals".

1. Repo-Secret `CLOUDFLARE_API_TOKEN`: ein Token nur für dieses Konto mit den Rechten Workers Editor und D1 Write sowie für die Zone discipals.app Workers Routes Write. Workers Editor legt keine neuen Worker an, der für prod entsteht mit Schritt 2
2. `AUTH_SECRET` je Umgebung. In dev ist es gesetzt, für prod vor dem ersten Release: `openssl rand -hex 32 | npx wrangler secret put AUTH_SECRET --env prod`
3. Settings > General > Pull Requests: beim Squash-Merge "Pull request title" als Vorgabe wählen, sonst nimmt GitHub bei nur einem Commit dessen Titel
4. Fotos: in dev eingerichtet (Speicher `discipals-dev-fotos`, EU). Für prod den Speicher vor dem ersten Release anlegen, wie in `wrangler.jsonc` beschrieben

## Als Nächstes

1. Push und Login-Mail auf echten Geräten prüfen

## Secrets je Umgebung

Mit `npx wrangler secret put <NAME> --env dev` (oder `prod`). Fehlt eine Gruppe, ist nur dieser Weg aus.

- `AUTH_SECRET`: mindestens 32 Zeichen
- Mailversand (Scaleway Transactional Email): `SCW_SECRET_KEY`, `SCW_PROJECT_ID`, `MAIL_FROM` (Adresse einer bei Scaleway geprüften Domain, z. B. `login@discipals.app`)
- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- Apple: `APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`

Das Schlüsselpaar für Web Push legt die App beim ersten Gebrauch selbst in der Datenbank an.

Schrift: Sora unter der SIL Open Font License (siehe `licenses/`).

## Mitmachen

Fragen und Ideen gehören in die [Discussions](https://github.com/Ravio1i/discipals/discussions), Fehler in die [Issues](https://github.com/Ravio1i/discipals/issues/new/choose). Wie du mitentwickelst, steht in [CONTRIBUTING.md](CONTRIBUTING.md), der Umgang miteinander im [Verhaltenskodex](CODE_OF_CONDUCT.md). Sicherheitslücken bitte vertraulich melden, siehe [SECURITY.md](SECURITY.md). Wenn dir die App hilft, freue ich mich über [Unterstützung](https://github.com/sponsors/Ravio1i).

## Lizenz

Copyright 2026 Luka (@Ravio1i) und Beitragende. [AGPL-3.0-only](LICENSE). Die Lizenz gibt kein Recht, unter dem Namen dieser App aufzutreten. Die Schrift Sora steht unter der SIL Open Font License (`licenses/Sora-OFL.txt`).
