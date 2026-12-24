# Discipals

Challenges mit Freunden: eine Gruppe, ein Zeitraum (meist ein Monat), jeden Tag abhaken. Mit Streaks, Fotos und frechen Erinnerungen.

## Stand

Grundgerüst. Die App öffnet mit Beispieldaten im geplanten Look. Es gibt noch keine Anmeldung und nichts wird gespeichert.

- `src/worker.js`: die API unter `/api/` (bisher `health` und `pool`)
- `src/tage.js`: Rechnen mit Tagen: Ziel des Tages, Serie, Rekord, Stufen für den Streak-Kalender
- `src/pool.js`: fertige Challenges zum Aussuchen
- `migrations/`: Datenbankschema (D1). Alles hängt an einer Gruppe, damit sich die Datenbank später aufteilen lässt
- `public/`: die installierbare Web-App ohne Build-Schritt

## Lokal starten

```bash
npm ci
npm run migrate:local
npm run dev        # http://localhost:8787
npm test
```

## Vor dem ersten Deploy

1. Datenbank mit EU-Vorgabe anlegen (geht nur beim Anlegen): `npx wrangler d1 create discipals --jurisdiction eu`
2. Die ausgegebene `database_id` in `wrangler.jsonc` eintragen, dort auch `"jurisdiction": "eu"` ergänzen
3. `npx wrangler d1 migrations apply discipals --remote`, dann `npm run deploy`

## Als Nächstes

1. Anmeldung: Google, E-Mail-Code mit Passkey, Apple
2. Gruppen mit Einladungslink, Challenge aus dem Pool starten, abhaken mit Kommentar und Foto
3. Push, Necken, Streak-Kalender

Schriften: Unbounded und Inter, beide unter der SIL Open Font License (siehe `licenses/`).
