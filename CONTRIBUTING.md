# Mitmachen bei Discipals

Schön, dass du helfen willst. Deutsch und Englisch sind beide willkommen. *Issues and pull requests in English are welcome.*

## Wohin womit

- **Frage oder lose Idee:** [Discussions](https://github.com/Ravio1i/discipals/discussions)
- **Fehler oder konkreter Vorschlag:** [Issue](https://github.com/Ravio1i/discipals/issues/new/choose), vorher kurz nach einem gleichen suchen
- **Sicherheitslücke:** nie öffentlich, siehe [SECURITY.md](SECURITY.md)

Bitte nie Namen, Fotos, E-Mail-Adressen oder Einladungslinks in Issues, Screenshots, Tests oder Pull Requests, auch nicht die eigenen.

## Lokal starten

```bash
npm ci
npm run migrate:local
printf 'MAIL_MODE=log\nAUTH_SECRET=%s\n' "$(openssl rand -hex 32)" > .dev.vars
npm run dev        # http://localhost:8787
npm test
```

## Pull Requests

1. Bei größeren Änderungen zuerst ein Issue oder eine Discussion, damit niemand umsonst arbeitet.
2. Fork, eigener Branch, eine Sache pro Pull Request.
3. Neues Verhalten bekommt einen Test, `npm test` ist grün.
4. Der Titel ist ein [Conventional Commit](https://www.conventionalcommits.org/de/v1.0.0/), zum Beispiel `fix: Serie zählt den ersten Tag mit`. Daraus entstehen Version und Änderungsliste.
5. Die Prüfungen `checks` und `security` müssen grün sein. Übernommen wird per Squash-Merge.

Worauf wir achten:

- Die App bleibt ohne Build-Schritt. Neue Pakete nur mit gutem Grund.
- Entscheidungen mit längerer Wirkung stehen als ADR in [`docs/adr`](docs/adr/README.md).
- Das Datenbankschema wächst nur: neue Migration anlegen, nie eine alte ändern.

## Lizenz deiner Beiträge

Discipals steht unter der [AGPL-3.0](LICENSE). Mit einem Pull Request bestätigst du, dass der Beitrag von dir ist oder du ihn weitergeben darfst, und stellst ihn unter diese Lizenz. Du erlaubst außerdem dem Betreiber (@Ravio1i), ihn zusätzlich unter anderen Bedingungen zu veröffentlichen, zum Beispiel in den App-Stores. Deine Rechte an deinem Beitrag behältst du.

Es gilt der [Verhaltenskodex](CODE_OF_CONDUCT.md).
