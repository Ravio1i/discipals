# Discipals

Challenges mit Freunden: eine Gruppe, ein Zeitraum (meist ein Monat), jeden Tag abhaken. Mit Streaks, Fotos und frechen Erinnerungen.

## Stand

Der Kern läuft lokal: Gruppe anlegen, per Link beitreten, Challenge aus dem Pool starten, abhaken mit Kommentar oder Foto, zurücknehmen, mehrere Gruppen auf der Heute-Seite, Fotos der Gruppe und der Streak-Kalender im Profil. Es fehlen noch Anmeldung und Push. Ohne Anmeldung zeigt die App Beispieldaten.

- `src/worker.js`: die API unter `/api/`, Sitzung per Cookie, Schreiben nur von der eigenen Seite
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
echo 'DEV_USER=Luka' > .dev.vars   # meldet lokal ohne Login an, gilt nur auf localhost
npm run dev        # http://localhost:8787
npm test
```

## Vor dem ersten Deploy

1. Datenbank und Fotospeicher mit EU-Vorgabe anlegen (geht nur beim Anlegen): `npx wrangler d1 create discipals --jurisdiction eu` und `npx wrangler r2 bucket create discipals-fotos --jurisdiction eu`
2. Die ausgegebene `database_id` in `wrangler.jsonc` eintragen, dort auch `"jurisdiction": "eu"` ergänzen
3. `npx wrangler d1 migrations apply discipals --remote`, dann `npm run deploy`

## Als Nächstes

1. Anmeldung: Google, E-Mail-Code mit Passkey, Apple
2. Push und Necken
3. Kalender pro Gruppe, Challenge mit eigenen Angaben anlegen

Schriften: Unbounded und Inter, beide unter der SIL Open Font License (siehe `licenses/`).
