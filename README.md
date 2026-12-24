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

## Vor dem ersten Deploy

Die Datenbank `discipals` gibt es schon, mit EU-Vorgabe im Cloudflare-Konto "discipals".

1. R2 im Konto einschalten und den Fotospeicher mit EU-Vorgabe anlegen (geht nur beim Anlegen): `npx wrangler r2 bucket create discipals-fotos --jurisdiction eu`, dann in `wrangler.jsonc` beim Speicher `"jurisdiction": "eu"` ergänzen
2. Geheimnis für die Anmeldung hinterlegen: `openssl rand -hex 32 | npx wrangler secret put AUTH_SECRET`
3. `npx wrangler d1 migrations apply discipals --remote`, dann `npm run deploy`

## Als Nächstes

1. Mailversand über Scaleway, dann Google, Passkey und Apple
2. Push und Necken
3. Kalender pro Gruppe, Challenge mit eigenen Angaben anlegen

Schriften: Unbounded und Inter, beide unter der SIL Open Font License (siehe `licenses/`).
