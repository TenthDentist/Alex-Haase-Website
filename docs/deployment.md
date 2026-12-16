# Production provisioning

This is the human-run sequence for project `alex-haase-website`. OpenTofu and the workflows are in the repository. Applying them creates real resources and starts billing. The commands below are for Daniel to run after reading them. They are separated into checks, local setup, and changes.

The stack is one production environment in `us-central1`. Initial staging uses Cloud Run's deterministic HTTPS URL (`https://web-<project-number>.us-central1.run.app`, printed by `tofu output canonical_url`), with no personal domain or DNS setup. Moving to the client domain later changes configuration and DNS without recreating the database, bucket, or Cloud Run service.

## What gets created

Bootstrap (`infra/bootstrap`) is the foundation. It is applied once and then left alone:

- State bucket `alex-haase-website-tfstate`, versioned, not public
- Workload Identity pool that accepts only `TenthDentist/Alex-Haase-Website` on `main`, and only the plan, apply, and deploy workflows
- Service accounts `gha-plan`, `gha-apply`, and `gha-deploy`
- Secret container `better-auth-secret`, with no secret value in state

Production (`infra/production`) is the application:

- Cloud SQL for PostgreSQL 17, Enterprise, zonal `db-f1-micro`, 10 GB SSD, autoresize capped at 30 GB, 7 backups, no point-in-time recovery
- Private files bucket `alex-haase-website-files`, 7-day soft delete
- Artifact Registry repository `app`
- Cloud Run service `web` and job `migrate`
- Runtime service account `web-runtime` and migration service account `db-migrate`
- A $25 monthly budget with alerts at 50%, 80%, and 100% of actual spend
- Cloud Storage data-access audit logs
- Domain mapping only after `enable_domain_mapping` is set to true

User folders, user service accounts, and HMAC keys are created by the running application. They are not in OpenTofu.

## Cost

The earlier estimate was about $10–12 a month while idle, mostly the Cloud SQL instance, which does not scale to zero. Shared-core Cloud SQL has no SLA. The $25 budget sends email. It does not stop spending.

Extra charges come from disk growth up to the 30 GB cap, backup storage, files kept by the 7-day soft delete (including overwritten objects), container images, logs, and egress. Audit logs are billed. Confirm current prices in the billing console before the first apply.

## Checks

These commands only read. Use the project flag every time.

```bash
gcloud auth list
gcloud config get-value account
gcloud config get-value project
gcloud projects describe alex-haase-website --project=alex-haase-website
gcloud billing projects describe alex-haase-website --project=alex-haase-website
gh repo view TenthDentist/Alex-Haase-Website --json nameWithOwner,defaultBranchRef
```

Stop if any of these are wrong:

- The active account is not one you mean to use for this client project.
- The project id is not `alex-haase-website`.
- Billing is not enabled on that project.
- You cannot act as a project owner. After the bucket policies are applied, object access is kept for project owners and removed for project editors and viewers.
- The billing account currency is not USD. The budget is created in USD.
- You cannot create a budget on that billing account. Costs Manager or Billing Account Administrator is enough.

`gcloud auth login` does not give OpenTofu credentials. Set application default credentials and the quota project:

```bash
gcloud auth application-default login
gcloud auth application-default set-quota-project alex-haase-website --project=alex-haase-website
gcloud config set project alex-haase-website
```

That writes credentials on this machine. It does not change the cloud project.

Install OpenTofu 1.12 or 1.13, and a local `psql` client before the database grant step.

## Bootstrap

From the repository root:

```bash
cd infra/bootstrap
tofu init -backend=false -input=false
tofu plan -input=false -out=/tmp/alexhaase-bootstrap.tfplan
```

Read the plan. It should create the state bucket, three GitHub service accounts, the workload identity pool, and the empty secret. It should not mention any other project.

```bash
tofu apply /tmp/alexhaase-bootstrap.tfplan
```

The first run can fail while APIs finish enabling. Run the same plan and apply again. Do not import or destroy resources to get past that.

Copy the state into the new bucket. This asks for confirmation:

```bash
tofu init -migrate-state
tofu state list
```

`tofu state list` must show the bucket, the pool, the three service accounts, and the secret. Then delete the local state files so a later command cannot apply a stale copy:

```bash
rm terraform.tfstate terraform.tfstate.backup
```

If the bucket name is already taken, stop. The name is fixed in `infra/bootstrap/variables.tf`, `infra/bootstrap/versions.tf`, and `infra/production/versions.tf`. Those three have to change together, before any of this is applied.

## Billing access for GitHub

Your user can create the budget on the first apply. Later GitHub applies need their own access. Replace the billing account id. Do not look through other billing accounts in the process.

```bash
gcloud billing accounts add-iam-policy-binding BILLING_ACCOUNT_ID \
  --member="serviceAccount:gha-plan@alex-haase-website.iam.gserviceaccount.com" \
  --role="roles/billing.viewer"

gcloud billing accounts add-iam-policy-binding BILLING_ACCOUNT_ID \
  --member="serviceAccount:gha-apply@alex-haase-website.iam.gserviceaccount.com" \
  --role="roles/billing.costsManager"
```

`roles/billing.costsManager` can edit budgets. It cannot change which project the account pays for.

## Auth secret

Create version 1 before the production apply. The value never goes in git, state, or a GitHub secret. Cloud Run mounts version `1` until `auth_secret_version` changes.

```bash
openssl rand -base64 48 | gcloud secrets versions add better-auth-secret \
  --project=alex-haase-website \
  --data-file=-
```

Do not pass the value with `echo`. To rotate later, add version 2 the same way, change `auth_secret_version` in `infra/production/variables.tf`, and apply. Existing sessions stop working because they were signed with the old value. Disable the old version only after the new revision is healthy.

## Production apply

From the repository root:

```bash
cd infra/production
cp local.auto.tfvars.example local.auto.tfvars
```

Edit `local.auto.tfvars` with the real billing account id and the alert address. The file is gitignored.

```bash
tofu init -input=false
tofu plan -input=false
```

Read the plan before applying. Cloud SQL takes several minutes. If the API rejects PostgreSQL 17, stop. The local database is PostgreSQL 17, so a different major version would be a real change.

If the apply stops because `allUsers` is blocked by an organization policy, stop. The site has to be publicly reachable, and that policy would need a decision before using a different edge.

```bash
tofu apply
```

`enable_domain_mapping` stays false and `canonical_domain` stays empty, so this apply does not require a custom domain to be verified and does not create domain mappings.

The service starts on `us-docker.pkg.dev/cloudrun/container/hello` until the deploy workflow replaces the image. OpenTofu ignores later image changes. After the real app is deployed, open `tofu output canonical_url` (not the hash-based `service_uri`) so sign-in and direct uploads match `BETTER_AUTH_URL` and bucket CORS.

If the Cloud Run revision is unhealthy, confirm secret version 1 exists and that a minute or two has passed since the accessor binding was created, then run the apply again.

Compare these outputs with `infra/production/grants.sql` before continuing. They must be exactly:

- `web-runtime@alex-haase-website.iam`
- `db-migrate@alex-haase-website.iam`

## Database grants

Cloud SQL can make a new IAM user a `cloudsqlsuperuser`. The web service must not keep that role. The migration job must keep it, and the web service needs DML on tables the migration job creates.

Set a postgres password. The prompt does not put it in shell history. This password is not stored in OpenTofu.

```bash
gcloud sql users set-password postgres \
  --project=alex-haase-website \
  --instance=alexhaase \
  --prompt-for-password
```

From the repository root, connect and run the script. There are no authorized networks; `gcloud sql connect` uses the Cloud SQL proxy. Start in the repository root so the `\i` path below resolves.

```bash
gcloud sql connect alexhaase \
  --project=alex-haase-website \
  --user=postgres \
  --database=alexhaase
```

At the `psql` prompt:

```text
\i infra/production/grants.sql
```

The last query lists role membership. `db-migrate@alex-haase-website.iam` should be a member of `cloudsqlsuperuser`. `web-runtime@alex-haase-website.iam` should not. Run the script again any time; it is safe to repeat, including after the first migration.

The web pool uses at most 3 connections per instance, and the service is capped at 3 instances. Leave headroom for the migration job and an admin session. `db-f1-micro` has a small `max_connections` and no SLA. IAM logins on a shared-core instance can take several seconds; the application waits up to 15 seconds for a connection.

Maintenance is Sunday at 09:00 UTC. Backups start at 08:00 UTC and 7 are kept.

## GitHub

Set variables on `TenthDentist/Alex-Haase-Website`. The workload identity value is the `workload_identity_provider` output from bootstrap.

```bash
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER \
  --repo TenthDentist/Alex-Haase-Website \
  --body "projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/github"

gh variable set BILLING_ACCOUNT_ID \
  --repo TenthDentist/Alex-Haase-Website \
  --body "BILLING_ACCOUNT_ID"

gh variable set BUDGET_ALERT_EMAIL \
  --repo TenthDentist/Alex-Haase-Website \
  --body "you@example.com"
```

Do not create a service account key, and do not add the auth secret as a GitHub secret.

Recommended branch protection on `main`, which you apply yourself:

- Require a pull request before merging.
- The plan, apply, and deploy workflows refuse a dispatch that is not from `main`.
- A project owner can still bypass protection. That owner can change the apply workflow, and the apply identity can change project IAM. Protecting `main` is the control that keeps that identity inside this repository.

Workload identity changes can take about five minutes to propagate.

## First release

Push `main` only when you want GitHub to have these workflows. I have not pushed. A pull request runs CI with no cloud credentials. A push to `main` runs CI, saves the tested image for three days, and then Deploy publishes that image.

If that push happens before the service, registry, and GitHub variables exist, Deploy fails and the site is unchanged. After grants and the variables are in place, dispatch **Deploy** on `main` for the first release. A manual dispatch builds the image again from that commit. Later pushes deploy the image CI tested, without building it a second time.

Deploy does four things, in order:

1. Refuse the commit if it is not the current tip of `origin/main`.
2. Push the image to `us-central1-docker.pkg.dev/alex-haase-website/app/web` and deploy by digest.
3. Update the migration job, run it, and wait.
4. Only after the migration succeeds, move the web service to that same digest and record the commit on the revision.

A failed migration does not change the serving revision. Drizzle records finished migrations, so running the job again continues rather than repeating them. Rolling the service back to an older revision does not roll the database back. Review a destructive migration before it merges.

The same GitHub concurrency group covers plan, apply, and deploy, and it does not cancel an in-progress job. A laptop is not part of that group. Do not run `tofu apply` locally while a GitHub plan, apply, or deploy is running.

OpenTofu apply re-plans the commit you dispatch. It does not replay an earlier saved plan. A saved plan can put an older container image back, because the Cloud Run API update sends the image it saw when the plan was made. The apply workflow does not use a saved plan. Do not run `tofu apply tfplan` for this stack.

Logs:

```bash
gcloud run jobs executions list \
  --job=migrate \
  --region=us-central1 \
  --project=alex-haase-website

gcloud run services logs read web \
  --region=us-central1 \
  --project=alex-haase-website
```

To serve a previous revision without changing the database:

```bash
gcloud run revisions list \
  --service=web \
  --region=us-central1 \
  --project=alex-haase-website

gcloud run services update-traffic web \
  --to-revisions=REVISION_NAME=100 \
  --region=us-central1 \
  --project=alex-haase-website
```

Put traffic back on the latest revision with `--to-latest` when you are done. The next production apply also sets traffic to the latest revision.

A stuck state lock has no expiry. If the error names a lock id and you are sure no plan or apply is still running:

```bash
cd infra/production
tofu force-unlock LOCK_ID
```

## Custom domain (client cutover)

### 1. Verify the client's base domain

Verify ownership of the client's **base domain** in Search Console via a DNS TXT record on that domain. Do not change MX records or other mail records.

Search Console verification is per Google account. If you apply domain mappings through GitHub Actions (`tofu-apply.yml`), add `gha-apply@alex-haase-website.iam.gserviceaccount.com` as a **Verified Owner** (not only Full User) in [Google Search Console ownership](https://search.google.com/search-console/ownership). Otherwise apply domain-mapping changes locally with application default credentials from the verified Google account.

### 2. Map the client hostname

Add the client hostname to `extra_public_hosts` and set `enable_domain_mapping = true` in `infra/production/variables.tf`. Commit, plan, and apply. Print the records OpenTofu received from Cloud Run:

```bash
cd infra/production
tofu output domain_records
```

Add those DNS records at the client's DNS host. Certificate provisioning can take from a few minutes to a few hours. Check TLS with:

```bash
gcloud beta run domain-mappings describe \
  --domain=CLIENT_DOMAIN \
  --region=us-central1 \
  --project=alex-haase-website
```

### 3. Switch canonical host

Once HTTPS responds on the client hostname, move it into `canonical_domain` and clear `extra_public_hosts` in `infra/production/variables.tf`. Commit, plan, and apply. That updates `BETTER_AUTH_URL`, immediately drops `.run.app` from trusted sign-in origins and upload CORS, and requires users to sign in again on the new host. Public file paths stay `/u/:username/...` under the new host. rclone is unchanged, because it talks to Cloud Storage, not to the website.

### 4. Notes

Commit every variable change. A one-off `-var` that is not in git will be reverted by the next GitHub apply.

Native domain mapping is a preview feature. It can add latency, and it is only available in a handful of regions, including `us-central1`. There is no load balancer and no reserved address.

When HTTPS responds on the client domain, run the cloud checks in `docs/manual-tests.md`.

## Audit logs

Data read, data write, and admin read are enabled for `storage.googleapis.com` on the whole project, including the state bucket. In Logs Explorer:

```text
resource.type="gcs_bucket"
resource.labels.bucket_name="alex-haase-website-files"
```

Requests made by the website show the `web-runtime` service account. They do not show the Better Auth user. rclone calls, when Google records them, should show that user's own service account. The XML API used by HMAC credentials is not guaranteed to log every call. Logs do not contain file bytes, upload session URIs, HMAC secrets, or the auth secret.

## Security limits that are intentional

- `web-runtime` can create service accounts and HMAC keys for any service account in the project. A compromised server could mint a storage key for an identity that can read Terraform state. The application code cannot prevent that. The runtime account is not granted object access on the state bucket itself.
- `gha-apply` can edit project IAM. It cannot administer the workload identity pool, create service account keys, or read the auth secret. Only `.github/workflows/tofu-apply.yml` on `main` can impersonate it.
- `gha-deploy` can publish images and run new code as `web-runtime` and `db-migrate`. It cannot change IAM or read the secret.
- `gha-plan` can list HMAC key ids through the security reviewer role. It cannot create keys or read object bytes, except the state objects it needs for the plan.
- Project editors and viewers do not get object access on either bucket. Project owners do.
- There is no customer-managed encryption key. Google encrypts the buckets at rest, and the bucket policies are the access control.
- Registration stays limited to the two allowlisted addresses. There is still no email verification.

## Client handoff

The GCP project and the GitHub repository stay with the client. Billing stays on the client's billing account. Nothing in the stack depends on Daniel's personal GCP project or personal domain.

Another owner operates OpenTofu with application default credentials and the same two roots. GitHub deploys and applies through workload identity, without a key file. If Daniel's user is removed, confirm another owner can read the state bucket, run the grants script, and dispatch the three workflows.

If the repository moves to another GitHub owner, update `github_owner_id` and `github_repository` in the bootstrap stack and apply bootstrap before the next workflow run. The numeric repository id stays with the repo. If the GCP project moves to another billing account, review the budget and the two billing IAM bindings.

Buckets, Cloud SQL, the secret, the workload identity pool, and the Cloud Run service and job are marked so OpenTofu will not destroy them. Removing that protection is a code change, reviewed like any other.

## Offline validation

These commands do not contact the state bucket or change the project. `validate` checks the configuration. It is not a plan.

```bash
tofu fmt -check -recursive
tofu -chdir=infra/bootstrap init -backend=false -input=false
tofu -chdir=infra/bootstrap validate
tofu -chdir=infra/production init -backend=false -input=false
tofu -chdir=infra/production validate
```
