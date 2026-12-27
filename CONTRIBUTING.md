# Contributing to Discipals

Great that you want to help. Please write issues, pull requests and commits in English. The app itself and the comments in the code are in German.

## Where to go

- **Question or loose idea:** [Discussions](https://github.com/trashures/discipals/discussions)
- **Bug or concrete suggestion:** [Issue](https://github.com/trashures/discipals/issues/new/choose), please check for an existing one first
- **Security vulnerability:** never in public, see [SECURITY.md](SECURITY.md)

Please never put names, photos, email addresses or invitation links in issues, screenshots, tests or pull requests, not even your own.

## Personal data

`npm ci` sets up a check that looks for access codes, email addresses, phone numbers and secret files before every commit and push. CI runs the same check again. People in tests are called "Test" or are made up.

It only recognises real names with your own list on your device, one name per line in `~/.config/datenschutz/namen.txt`. That list never belongs in the repository. If the check fails, never bypass it with `--no-verify`.

## Running it locally

You need Node 22 or later, CI uses 26. You do not need a Cloudflare account.

```bash
npm ci
npm run migrate:local
printf 'MAIL_MODE=log\nAUTH_SECRET=%s\n' "$(openssl rand -hex 32)" > .dev.vars
npm run dev        # http://localhost:8787
npm test
```

## Pull requests

1. For larger changes, open an issue or a discussion first so nobody works for nothing.
2. Fork, separate branch, one thing per pull request.
3. New behaviour gets a test, `npm test` passes.
4. The title is a [Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/) in English, for example `fix: count the first day of a streak`. Version and changelog are generated from it.
5. The checks `checks` and `security` must pass. Pull requests are squash merged.

What we care about:

- The app stays without a build step. New packages only for a good reason.
- Decisions with a lasting effect are recorded as ADRs in [`docs/adr`](docs/adr/README.md).
- The database schema only grows: add a new migration, never change an old one.

## Licence of your contributions

Discipals is licensed under the [AGPL-3.0](LICENSE). Your contribution is under the same licence.

So that Discipals can also be offered in app stores or with paid features, you additionally grant the operator (@Ravio1i) a non-exclusive, royalty-free, irrevocable, worldwide, perpetual, transferable and sublicensable right to use, modify, distribute and make publicly available your contribution in all known types of use, and to offer it under any licences, including commercial and proprietary ones. You keep your rights to your contribution and may use it elsewhere.

You confirm that the contribution is your own work, that neither your employer nor anyone else holds rights to it, and that you name any third-party code and its licence in the pull request. Before we merge your first contribution, we ask you to confirm this with a comment in the pull request: "I agree to the contribution terms in CONTRIBUTING.md."

The [Code of Conduct](CODE_OF_CONDUCT.md) applies.
