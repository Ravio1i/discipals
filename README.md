# Discipals

Challenges mit Freunden: eine Gruppe, ein Zeitraum (meist ein Monat), jeden Tag abhaken. Mit Streaks, Fotos und frechen Erinnerungen.

## Stand

Der Kern läuft lokal: Gruppe anlegen, per Link beitreten, Challenge aus dem Pool starten, abhaken mit Kommentar oder Foto, zurücknehmen, mehrere Gruppen auf der Heute-Seite, Fotos der Gruppe, der Streak-Kalender im Profil und die Anmeldung per E-Mail-Code. Es fehlen noch der echte Mailversand, Google, Apple, Passkey und Push. Ohne Anmeldung zeigt die App Beispieldaten.

- `src/worker.js`: die API unter `/api/`, Sitzung per Cookie, Schreiben nur von der eigenen Seite
- `src/anmeldung.js`: Anmeldung per E-Mail-Code (sechs Ziffern, zehn Minuten, fünf Versuche, Grenzen je Adresse und IP) und Sitzungen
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

1. Repo-Secret `CLOUDFLARE_API_TOKEN`: ein Token nur für dieses Konto mit den Rechten Workers Scripts (Edit) und D1 (Edit) sowie für die Zone discipals.app Workers Routes (Edit)
2. `AUTH_SECRET` je Umgebung. In dev ist es gesetzt, für prod vor dem ersten Release: `openssl rand -hex 32 | npx wrangler secret put AUTH_SECRET --env prod`
3. Settings > General > Pull Requests: beim Squash-Merge "Pull request title" als Vorgabe wählen, sonst nimmt GitHub bei nur einem Commit dessen Titel
4. Fotos: R2 im Konto einschalten, dann die Speicher anlegen und eintragen, wie in `wrangler.jsonc` beschrieben

## Als Nächstes

1. Mailversand über Scaleway, dann Google, Passkey und Apple
2. Push und Necken
3. Kalender pro Gruppe, Challenge mit eigenen Angaben anlegen

Schriften: Unbounded und Inter, beide unter der SIL Open Font License (siehe `licenses/`).
