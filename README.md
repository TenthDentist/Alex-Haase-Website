# Alex Haase website

Nuxt application for publishing site pages from Markdown and storing private files in object storage. Accounts, access rules, and credential records live in PostgreSQL. File bytes are uploaded directly to object storage and downloaded through the site after the current access rule is checked.

This repository currently contains the local application, its production image, and the emulator-backed test stack. OpenTofu, Google Cloud provisioning, and GitHub Actions are not part of this pass.

## Local stack

Docker Compose runs Nuxt, PostgreSQL 17, and fake-gcs-server 1.56.1. Open the site at `http://localhost:3000`. `localhost` and `127.0.0.1` are different origins, so use `localhost` for development.

```bash
docker compose up --build
```

The first start installs dependencies in the development image, applies the committed SQL migrations, and creates the `user-files` bucket in the emulator. Local registration is unrestricted because `ALLOW_UNRESTRICTED_SIGNUP=true` and `DEPLOYMENT_ENV=local`. The production image refuses that combination.

PostgreSQL is published on `127.0.0.1:5432` and the emulator on `127.0.0.1:4443`. The database user and password in Compose are for this local stack only.

Apply migrations again from the repository root:

```bash
docker compose run --rm migrate
```

## Tests

Unit tests do not need Docker:

```bash
cd nuxt
npm run test:unit
npm run typecheck
npm run lint
```

End-to-end tests build the production image and start an isolated Compose project named `alexhaase-test`. The app listens on `127.0.0.1:3001`, PostgreSQL on `127.0.0.1:5433`, and the emulator on `127.0.0.1:4444`. The database name is `alexhaase_test`. Playwright refuses to reset any other database or a Google API endpoint.

```bash
cd nuxt
npm run test:e2e
```

Before the browser tests, the setup project migrates a throwaway database twice with `node migrate.mjs`, truncates the `"user"` table, and empties the emulator bucket. It does not remove the Drizzle migration history.

## Useful paths

| Path | Purpose |
| --- | --- |
| `/` and `/about` | Markdown rendered by Nuxt Content |
| `/files` | Signed-in file browser |
| `/access` | Path rules for public and shared reads |
| `/credentials` | rclone credentials when the storage provider supports them |
| `/u/:username/...` | Authorized file download, including anonymous public files |

Access rules stay on paths. The longest matching path replaces both visibility and the reader list. `music/` does not include `music-backup/`. Renaming a file does not move its rule.

The emulator cannot create service accounts, managed folders, or HMAC keys. The credentials page says so, and issuance returns 501. The Cloud Storage implementation is in `nuxt/server/infrastructure/credentials/gcs.ts` and is not called in this environment. See `docs/emulator.md` and `docs/manual-tests.md`.

## Limits that are intentional

- Uploads go directly to storage. The site authorizes a session and does not receive the file body. A session URL is a secret; it is not stored.
- Downloads go through Nuxt so a file can become private on the next request. Responses use `Cache-Control: no-store`.
- Inline types are chosen from the filename. HTML, SVG, scripts, and unknown types download as attachments.
- Names containing `..`, empty segments, or other rejected characters are not opened through the site. An object uploaded outside the site may still appear to its owner as not addressable.
- Email changes and account deletion are disabled. There is no email verification, so an allowlisted address does not prove ownership. Create the first production accounts in a controlled way.
- A compromised application server that is allowed to create HMAC keys could create keys for other service accounts in the project. That risk is accepted for this version; the local emulator does not exercise it.
