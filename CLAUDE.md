# CLAUDE.md

Discipals, Aufbau und Betrieb: siehe `README.md`. Texte, Kommentare und Commits auf Deutsch.

- Änderungen über einen Branch und Pull Request, übernommen per Squash-Merge. Der PR-Titel wird die Commit-Nachricht und muss ein Conventional Commit sein, daraus entstehen Version und Änderungsliste. Für Nutzer verständlich schreiben.
- `npm test` muss grün sein, jede Änderung am Verhalten bekommt einen Test.
- `main` geht sofort auf dev, prod nur mit einem Release. Ein Release startet nur, wenn Luka es will.
- Migrationen dürfen nur ergänzen, sonst geht das Zurückrollen nicht. Eine Migration, die schon auf `main` liegt, nie ändern.
- Neue Bindungen in `wrangler.jsonc` für lokal, `env.dev` und `env.prod` eintragen, eine Umgebung erbt sie nicht.
- Geheimnisse und Daten echter Personen gehören nicht ins Repository, auch nicht in Tests oder Pull Requests.
