# Discipals

[![Licence: AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-blue)](LICENSE) [![Sponsor](https://img.shields.io/badge/sponsor-GitHub-ea4aaa)](https://github.com/sponsors/Ravio1i)

Challenges with friends: one group, one period (usually a month), check in every day. With streaks, photos and cheeky reminders. An installable web app on Cloudflare Workers. The app itself is in German.

## Status

Released as 0.x and running on dev and prod: create a group, join via link, start a challenge from the pool, check in with a comment or photo, undo, several groups on the Today page, the group's photos, the streak calendar in the profile, the monthly calendar of each group (me or everyone), challenges with your own settings, managing groups like in a chat group (admins, removing people, choosing who may invite and edit, renaming, new invitation link, leaving, ending a challenge; entries stay when someone leaves), deleting your account with all your entries and photos (ADR-0015), a start page for visitors who are not signed in, sign-in (email code, passkey, Google, Apple) and reminders via Web Push with teasing, plus your own reminder while something is still open, at one to three hours a day you choose, one message per group (8 pm by default, cron, hourly). The automated tests use mocked providers for Google, Apple and email delivery; checks with the real ones and on devices are tracked in [issue #14](https://github.com/trashures/discipals/issues/14). Without signing in, the app shows sample data.

- `src/worker.js`: the API under `/api/`, session via cookie, writes only from its own site
- `src/anmeldung.js`: sign-in by email code (six digits, ten minutes, five attempts, limits per address and IP) and sessions
- `src/passkey.js`, `src/oidc.js`: passkey as well as Google and Apple
- `src/wege.js`: the sign-in methods of an account: list, connect, disconnect. Only within ten minutes of signing in, and the last one stays (ADR-0013)
- `src/push.js`: Web Push. When someone checks in, the rest of the group hears about it, with one text for those still missing and another for those already done; plus one nudge per person, challenge and day, with a text and emoji of your own if you like, and your own reminders at the hours you choose. Quiet hours from 22:00 to 7:00 (messages wait until 7:00), three switches per account. The push is empty, the device fetches the text itself
- `src/kern.js`: groups, invitations, challenges, check-ins and the Today page
- `src/tage.js`: calculating with days: goal of the day, streak, record, levels for the streak calendar
- `src/pool.js`: ready-made challenges to choose from
- `migrations/`: database schema (D1). Everything belongs to a group so the database can be split later
- `public/`: the installable web app without a build step
- `public/impressum/`, `public/datenschutz/`: legal notice and privacy policy as plain pages without script, linked from the start page, the sign-in page and the profile. Name and address are placeholders in the repository, `deploy/rechtliches.mjs` fills them in during the deployment. If the app stores something new or uses another service, change the privacy policy in the same pull request
- `test/`: tests with `node --test` against a real in-memory SQLite database

## Running it locally

```bash
npm ci
npm run migrate:local
printf 'MAIL_MODE=log\nAUTH_SECRET=%s\n' "$(openssl rand -hex 32)" > .dev.vars   # locally the sign-in code is filled into the form
npm run dev        # http://localhost:8787
npm test
```

## Versions and deployments

| Environment | Address | What runs there |
|---|---|---|
| dev | https://dev.discipals.app | every merge to `main`, immediately |
| prod | https://discipals.app | only versions `vX.Y.Z` |

- Work happens on branches and reaches `main` through a squash-merged pull request. The title is a Conventional Commit in English and determines the version: `feat:` raises the middle number, `fix:` the last one, `docs:`, `chore:`, `infra:` and the others none. Until 1.0, a breaking change (`feat!:`) also only raises the middle number.
- Release: Actions > `release` > Run workflow. This sets the tag, writes the release notes and deploys the version to production. With `dry_run` it only shows the next version.
- Rolling back: Actions > `deploy` > `prod` with an older version. The database is not rolled back, so migrations may only add things.
- The running version is shown at `/version.json`.

### Setup

Dev and production have their own Workers, databases and secrets, all restricted to the EU in the "discipals" Cloudflare account.

1. Repository secret `CLOUDFLARE_API_TOKEN`: a token for this account only, with the permissions Workers Editor and D1 Write, plus Workers Routes Write for the zone discipals.app. Workers Editor cannot create new Workers, both already exist
2. Repository secret `IMPRESSUM` for the legal notice and the privacy policy, four lines: name, street with house number, postal code with town, email address. Without it no deployment runs
3. Secrets per environment, see below. `AUTH_SECRET` is set in dev and prod
4. Settings > General > Pull Requests: choose "Pull request title" as the default for squash merges, otherwise GitHub uses the commit's own title when there is only one commit
5. Photos: one bucket per environment in the EU, `discipals-dev-fotos` and `discipals-fotos`

## Next

1. Check push and the sign-in email on real devices

## Secrets per environment

With `npx wrangler secret put <NAME> --env dev` (or `prod`). If a group is missing, only that feature is off.

- `AUTH_SECRET`: at least 32 characters
- Email delivery (Scaleway Transactional Email): `SCW_SECRET_KEY`, `SCW_PROJECT_ID`, `MAIL_FROM` (an address on a domain verified with Scaleway, e.g. `login@discipals.app`)
- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- Apple: `APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`

The app creates the key pair for Web Push in the database itself on first use.

Font: Sora under the SIL Open Font License (see `licenses/`).

## Contributing

Questions and ideas belong in the [Discussions](https://github.com/trashures/discipals/discussions), bugs in the [Issues](https://github.com/trashures/discipals/issues/new/choose). [CONTRIBUTING.md](CONTRIBUTING.md) explains how to help with development, the [Code of Conduct](CODE_OF_CONDUCT.md) how we treat each other. Please report security vulnerabilities privately, see [SECURITY.md](SECURITY.md). If the app helps you, I appreciate your [support](https://github.com/sponsors/Ravio1i).

## Licence

Copyright 2026 Luka (@Ravio1i) and contributors. [AGPL-3.0-only](LICENSE). The licence does not grant any right to use the name of this app. The font Sora is licensed under the SIL Open Font License (`licenses/Sora-OFL.txt`).
