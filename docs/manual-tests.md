# Manual tests

Automated Playwright coverage uses the local production image, PostgreSQL 17, and fake-gcs-server 1.56.1. The checks below are manual because that emulator does not implement the production behavior, or because they require the live project. None of the cloud checks have been run.

## Signup allowlist

Reason: local and Playwright environments set `ALLOW_UNRESTRICTED_SIGNUP=true`. The production image refuses to start when that flag is combined with `DEPLOYMENT_ENV=production`. The unit tests cover the allowlist function. This check covers the real registration endpoint.

Prerequisite: a deployment whose `DEPLOYMENT_ENV` is `production` and whose `ALLOW_UNRESTRICTED_SIGNUP` is unset. Do not create accounts until the people who own these addresses are ready. Without email verification, the allowlist does not prove that the caller owns the address; create the first accounts in a controlled way, or close registration after onboarding.

1. `POST /api/auth/sign-up/email` as `alex@alex-haase.com` with a username and password. Expect the account to be created.
2. Repeat for `danielellisdevelopment@gmail.com`. Expect success.
3. Repeat for an unrelated address. Expect the server to reject it.
4. Confirm the public client configuration does not expose `ALLOW_UNRESTRICTED_SIGNUP`.

## Real Cloud Storage and rclone

Reason: fake-gcs-server 1.56.1 returns 404 for HMAC, managed-folder, and service-account APIs, and it accepts unauthenticated JSON and XML requests. A local success would not show that a key is limited to one prefix.

Prerequisite: the application bucket exists, the Nuxt runtime can create service accounts, managed folders, and HMAC keys, and rclone is installed. Use a disposable user. Do not run this against the emulator.

1. Issue a credential in the website and save the downloaded config. Confirm the secret is not present in the database.
2. `rclone lsf files:` lists only that user's objects.
3. Upload, read, overwrite, delete, and `rclone sync` a small directory through the config.
4. Edit the config so the alias points at another user's prefix, the bucket root, and a different bucket, including the infrastructure state bucket. Each attempt must be denied. Do not read object bodies from the state bucket.
5. Repeat a list with a corrupted secret. Expect denial.
6. Revoke the credential in the website. After provider propagation, the same config must be denied. Record how long propagation took.
7. Confirm a second active credential still works after the first is revoked.

## Production browser upload

Reason: emulator CORS passed for the local ports, but the production bucket CORS and HTTPS session URL still have to be checked on the real bucket.

1. From the production origin, upload one small file and one file larger than 256 KiB.
2. Confirm the browser PUT goes to the session URL and that the site request contains only the file name and size.
3. Overwrite the same path and confirm the new bytes are served to the owner.
4. Confirm the session URL is not written to the database or application logs.

## Cloud smoke checks

These are not executed. Run them after the provisioning sequence in `docs/deployment.md`. The agent does not run them.

- GitHub Actions can mint a short-lived token for the intended workload identity, and an unrelated workflow cannot.
- The web service connects to Cloud SQL with IAM authentication and can read and write rows. The migration job can apply SQL. The web service cannot change schema.
- The public URL is HTTPS on the intended domain, and file responses still send `Cache-Control: no-store`.
- Cloud audit logs show storage and IAM administrative events. They do not record every data read. Expect the normal Cloud Run, Cloud SQL, and Cloud Storage charges for a small smoke test.
