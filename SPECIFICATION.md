# Alex Haase Website — V1 implementation specification

**Audience:** Coding agent implementing the project in Cursor, and Daniel Ellis, the developer responsible for reviewing and deploying it.  
**Scope:** Local-first implementation, automated testing, infrastructure-as-code preparation, and deployment documentation. Live cloud provisioning is explicitly excluded from the agent's authority.

## Contents

- [1. Product context and goals](#1-product-context-and-goals)
- [2. How to interpret this specification](#2-how-to-interpret-this-specification)
- [3. Non-negotiable agent permissions and resource boundaries](#3-non-negotiable-agent-permissions-and-resource-boundaries)
- [4. Agreed technology stack](#4-agreed-technology-stack)
- [5. Repository, code quality and design conventions](#5-repository-code-quality-and-design-conventions)
- [6. Local development and production parity](#6-local-development-and-production-parity)
- [7. Authentication and account model](#7-authentication-and-account-model)
- [8. Database and migrations](#8-database-and-migrations)
- [9. File storage and provider boundaries](#9-file-storage-and-provider-boundaries)
- [10. Authorization and file access rules](#10-authorization-and-file-access-rules)
- [11. File operations, direct uploads and API design](#11-file-operations-direct-uploads-and-api-design)
- [12. File serving, native playback and caching](#12-file-serving-native-playback-and-caching)
- [13. Production infrastructure and delivery](#13-production-infrastructure-and-delivery)
- [14. Testing strategy and emulator investigation](#14-testing-strategy-and-emulator-investigation)
- [15. Explicit V1 exclusions](#15-explicit-v1-exclusions)
- [16. Implementation sequence and handoff](#16-implementation-sequence-and-handoff)
- [17. Technical reference pointers](#17-technical-reference-pointers)

## 1. Product context and goals

Build a small, content-managed website for Alex Haase that also acts as a personal file hosting, synchronization and publishing system. The application is intended particularly for music and audio-related work. Users should be able to upload and organize recordings, documents and other files, and selectively publish files at stable, username-based URLs. They should also be able to synchronize their own files from their computers using rclone without going through the website for every transfer.

The site has two distinct content systems:

- **Website content:** Markdown committed to GitHub by the client, processed by Nuxt Content, and deployed with the application. All website content editing happens in repository Markdown; there is no in-application CMS or file-content editor.
- **User files:** Private object storage, with a dedicated directory for each user. Users control who can read their files through the website; only the owner may write to their own files. External rclone credentials give the owner direct read/write access to their own storage directory. Users edit files with their own local tools and upload or synchronize replacements as needed; the website does not provide file-content editing.

Initially there are just two trusted users, Alex and Daniel. Nevertheless, the data model, account lifecycle and file isolation must support additional users without infrastructure changes. This is a deliberately modest V1: favor straightforward code, standard tools, default styling, low idle costs and portability of the application over elaborate infrastructure or speculative features.

## 2. How to interpret this specification

**Requirements** are the agreed architecture, explicitly selected libraries, security boundaries, user-facing behavior and operational constraints in this document. Implement these as written. If a serious incompatibility, security issue, unexpected cost, or other material problem emerges, stop at that decision and discuss it with Daniel before changing the architecture or replacing a selected library. Do not silently work around an important requirement.

**Implementation guidance** (example schemas, function names, API paths, directory layout, individual settings, exact test fixture design and suggested resource sizes) is intentionally flexible. Use these ideas as a strong starting point, but choose a clearly better implementation when appropriate without requiring approval for every small detail. Keep the code simple and strongly typed. Select mutually compatible, stable dependency versions; verify version-specific APIs and commit appropriate lockfiles.

**Unverified behavior** is identified explicitly, especially cloud storage emulation. Investigate locally before making assumptions. Do not claim an integration works unless it has actually been exercised. Where a test cannot faithfully run locally, document the limitation and manual test instead of introducing mocks or pretending to have verified real cloud security.

## 3. Non-negotiable agent permissions and resource boundaries

### 3.1 Authorized resources only

| System | Authorized target |
| --- | --- |
| GitHub | [`TenthDentist/Alex-Haase-Website`](https://github.com/TenthDentist/Alex-Haase-Website) |
| Google Cloud | Project ID `alex-haase-website` ([console](https://console.cloud.google.com/welcome?authuser=1&project=alex-haase-website)) |
| Local workspace | This repository and its local development/test resources |

The client has already created the GitHub repository and GCP project. Daniel should have access via the locally configured `gh` CLI and the `gcloud` CLI using his `danielellisdevelopment.com` GCP identity. Do not assume the exact account email or change the active identity without permission.

If inspection is useful, target the repository explicitly (for example `gh repo view TenthDentist/Alex-Haase-Website`) or the project explicitly (for example `gcloud projects describe alex-haase-website --project=alex-haase-website`). Use explicit project/repository flags or fully qualified resource names for any subsequent command. Verify that the target is correct before invoking it. Do not enumerate repositories, projects, billing accounts, organizations, or other private resources accessible through Daniel's credentials. Do not read any unrelated repositories or GCP projects, including for examples or troubleshooting. Do not inspect credential files, print tokens, or retrieve live secret payloads, production user data or state contents unnecessarily. Public documentation and public dependency sources may be consulted normally.

If the relevant project/repository cannot be accessed safely, report the blocker rather than searching elsewhere. There is no requirement to access the live project to complete the local implementation.

### 3.2 Cloud and remote operations are read-only

**The agent must NEVER initiate any live infrastructure provisioning, change or deployment, by any means.** This includes commands run locally, through GitHub Actions, APIs, the console, SDKs or scripts. In particular:

- Never run `tofu apply`, `tofu destroy`, imports, state migrations, state manipulation or other operations that modify live resources or remote state. Do not run a live-backend plan or trigger a remote plan workflow on your own; even planning may acquire a remote lock. Prepare the commands for Daniel instead.
- Never create/update/delete GCP resources, enable APIs, change billing or IAM, create cloud service accounts or HMAC keys, upload container images, execute Cloud Run jobs, deploy Cloud Run revisions, or change DNS. Do not perform live storage uploads or other application smoke tests that mutate cloud resources.
- Never dispatch a GitHub workflow, change repository settings/secrets/variables, or push changes to GitHub on your own. A push may trigger deployment. Local edits and local commits are fine; Daniel controls remote publishing and workflow execution.
- Do not run scripts or tests that can fall back to real GCP. Ensure local tests explicitly target local services and do not consume ambient ADC credentials or production endpoints.

You may create all infrastructure configuration, workflows, documentation, and bootstrap scripts locally. You may run local Docker Compose services, local database migrations, tests, builds, linters, and offline/backend-disabled OpenTofu initialization and validation. Downloading ordinary dependencies/providers for local work is fine. When a remote change becomes necessary, provide the exact proposed command(s), purpose, prerequisites, expected effect and any material costs/risks for Daniel to review and execute himself. Do not execute them after merely documenting them.

The production application will eventually be authorized to create user-specific storage resources at runtime. That is a requirement for the code, **not authorization for the coding agent to exercise that capability against the cloud during implementation.**

## 4. Agreed technology stack

| Layer | Selection |
| --- | --- |
| Application | Nuxt (modern Nuxt 4-compatible release), Vue, TypeScript, Nitro Node server |
| Styling and components | Tailwind CSS, shadcn-vue; defaults initially |
| Website text content | Nuxt Content, repository Markdown |
| Authentication | Better Auth, email/password, username support, Drizzle adapter |
| Database | PostgreSQL, standard `pg` driver, Drizzle ORM |
| Migrations | Drizzle Kit and committed migration files; Drizzle migrator for deployment where appropriate |
| File storage | Google Cloud Storage (GCS), `@google-cloud/storage` behind a small replaceable adapter |
| External file synchronization | rclone, provider-specific credential provisioning adapter; GCS HMAC/S3 interoperability initially |
| Packaging and local development | Docker, Docker Compose, PostgreSQL container, `fake-gcs-server` |
| Hosting | GCP Cloud Run service, Cloud Run Job for migrations |
| Managed PostgreSQL | Cloud SQL for PostgreSQL, IAM authentication in production |
| Registry | Artifact Registry |
| Infrastructure | OpenTofu, Google provider, dedicated GCS remote state bucket |
| CI/CD | GitHub Actions, GCP Workload Identity Federation (OIDC) |
| Production secrets | Secret Manager (initially Better Auth secret only) |
| Domain | Native Cloud Run domain mapping and managed HTTPS |
| Testing | Playwright end-to-end, real services locally; Vitest for useful isolated pure-function tests |

Use one Nuxt monolith and one application database. Do not introduce Kubernetes, VMs, microservices, a separate credential broker, or additional cloud services merely for abstraction. Keep Google-specific behavior near infrastructure boundaries rather than spreading it through business logic. Standard Docker and PostgreSQL are important portability choices; infrastructure itself may remain GCP-specific.

## 5. Repository, code quality and design conventions

Nuxt must live in its own top-level `nuxt/` directory, separate from infrastructure. A possible layout is:

```text
.
├── .cursor/rules/styling.mdc
├── .github/workflows/
│   ├── ci.yml
│   ├── tofu-plan.yml
│   ├── tofu-apply.yml
│   └── deploy.yml
├── nuxt/
│   ├── app/
│   ├── content/
│   ├── server/
│   │   ├── api/
│   │   ├── auth/
│   │   ├── db/
│   │   ├── services/
│   │   └── infrastructure/
│   ├── shared/
│   ├── drizzle/
│   ├── scripts/
│   ├── tests/
│   ├── Dockerfile
│   ├── nuxt.config.ts
│   ├── drizzle.config.ts
│   ├── tsconfig.json
│   ├── eslint.config.mjs
│   ├── playwright.config.ts
│   └── package.json
├── infra/
│   ├── bootstrap/
│   └── production/
├── compose.yaml
├── compose.test.yaml
├── docs/
│   └── manual-tests.md
└── README.md
```

The exact layout below the top level is a suggestion. Use conventional Nuxt structure and avoid needless layers. Ordinary infrastructure/client factories should be importable from Node scripts and tests, not depend on Nitro globals or Nuxt auto-imports.

### 5.1 TypeScript and linting

Establish strict TypeScript and ESLint configurations early, before building the application. Choose reasonable strict rules for TypeScript and `.vue` files, including prohibition of explicit `any`, unsafe operations, and unhandled promises where practical. Preserve Nuxt's generated typing configuration, check Vue templates, and avoid suppressing errors simply to make checks pass. Prefer clean, functional, well-typed code, including inferred return types where beneficial for API inference. Add explicit package scripts for lint, type-check, build, migrations and tests.

Enable Nuxt's `routeTypedFetch` and `strictRouteTypes` options using the actual configuration schema of the selected compatible version. Verify that they work, rather than adding ignored config keys. If the requested options are not available together in a suitable version, discuss the issue before dropping them. Strict typing does not replace runtime validation; Zod is a reasonable choice for input validation.

### 5.2 Cursor and UI styling

Create **only one initial Cursor rule** (for example `.cursor/rules/styling.mdc`, always applied):

> Prefer Tailwind utilities and existing shadcn-vue components.

Do not invent additional Cursor rules. Use Tailwind and shadcn-vue defaults for theme, spacing, typography and components. Avoid custom styling systems or unnecessary CSS. Keep the file-management interface functional and simple. Initial website content may be minimal placeholder Markdown rather than invented client copy.

## 6. Local development and production parity

**Implement and verify the application locally before any live provisioning.** Docker Compose should provide a convenient, repeatable development environment including:

- Nuxt with hot reload and mounted source, using a Docker development target.
- Real PostgreSQL with persistent local volumes; use the same major version intended for Cloud SQL.
- `fake-gcs-server` with persistent local storage and an initialized application bucket. Use the real Google storage SDK against the emulator, not mocked responses.

A separate test Compose override or configuration should run a production-built Nuxt container with isolated, disposable database and storage volumes. Reuse the real application code, migration runner, authentication and object-storage adapter. Provide health checks/readiness handling, deterministic initialization and a simple documented startup command such as `docker compose up --build`. Make it easy to run migrations and development commands in the container.

Use a multi-stage Dockerfile with development/build/runtime targets as appropriate. Production uses Nitro's standalone Node server, listens on `0.0.0.0` and honors the Cloud Run `PORT`. Include compiled migration runner, SQL migration files and required runtime dependencies in the release image. Ensure Nuxt Content works in the production image; its build-generated content database/assets are separate from the application PostgreSQL database. Use a non-root runtime user and keep credentials, local `.env` files and dependency caches out of the image and Git.

Use explicit environment configuration for local database URL, storage endpoint, bucket, browser-reachable upload endpoint, auth base URL and local auth secret. Configure emulator URLs so both server-side containers and the actual browser can reach the correct endpoints. Do not silently substitute production endpoints if local configuration is absent. Real cloud IAM/OIDC, Cloud Run scaling and possibly GCS HMAC/managed-folder behavior cannot be assumed to exist in the emulator; see section 14.

## 7. Authentication and account model

Use Better Auth with its Drizzle adapter and email/password only. No social authentication, email verification, email delivery integration, or administrator application role in V1. Include unique usernames (prefer Better Auth's username plugin if appropriate). Normalize and validate usernames; enforce uniqueness at the database level. Use usernames for user-facing routes, and immutable user IDs for authorization, storage and foreign keys. Reserve unsafe/ambiguous usernames as appropriate for routing. Username is not a storage principal or folder name.

### 7.1 Production signup restrictions

The server must hard-code this initial signup allowlist, comparing normalized email addresses:

- `alex@alex-haase.com`
- `danielellisdevelopment@gmail.com`

Enforce the restriction at the actual Better Auth server registration boundary, not just in the UI. Restrict alternate account-creation and email-change paths that could bypass it. An explicit server-only opt-in may permit unrestricted signups in local development and Playwright tests, defaulting to the restricted behavior. This must work with the production Docker build running locally; do not use `NODE_ENV` alone to distinguish cloud deployment from tests. Ensure the actual Cloud Run deployment cannot accidentally enable unrestricted signup. Do not expose this flag as public runtime config or a request parameter.

**Known V1 limitation:** without email verification, the allowlist does not prove ownership of an email address. Someone could claim an allowed address before the intended user does. Document this plainly and recommend controlled account creation before public exposure (or closing registration after onboarding if Daniel approves). Do not silently add email verification or replace the agreed registration model. Keep email changes and other unneeded account features disabled/not exposed initially.

Use secure session handling and cookies, proper Better Auth base URL and trusted origins, and a persistent high-entropy auth secret. Local development uses a local-only value; production uses Secret Manager.

### 7.2 Typed authenticated event handlers

Create reusable Nuxt event-handler wrappers around the normal server event handler pattern and Better Auth's session API. Provide a required-authentication variant (returns 401 for missing session, passes non-null typed user/session to the handler) and an optional-authentication variant (passes nullable user/session for public routes). Infer session types from Better Auth and preserve generic response types for Nuxt route inference. Use the correct H3 request header adapter for the selected versions.

Suggested names: `defineAuthenticatedEventHandler` and `defineOptionalAuthEventHandler`. Centralize repeated session lookup and error handling; keep resource-specific authorization in the relevant service. Every sensitive operation must derive the actor from the authenticated session, not a client-supplied user ID.

## 8. Database and migrations

Use PostgreSQL, `pg` and Drizzle ORM. Better Auth's required tables and application tables are defined in the Drizzle schema. Generate SQL migrations with Drizzle Kit, review them, commit them together with schema changes, and keep the repository as the schema/migration source of truth. Do not run `drizzle-kit push` against production, generate new migrations at deployment time, or migrate from each autoscaling web container on startup.

Suggested ordinary development commands: `db:generate` (Drizzle Kit generate), `db:migrate` (apply committed migrations), and a shared production migration runner using the Drizzle `node-postgres` migrator. Ensure initial migrations also cover Better Auth and all application tables. A fresh database must be reproducibly migratable.

The application and migration runner should share a small connection factory:

- Local: standard PostgreSQL connection string, local credentials.
- Production: Cloud SQL Node.js connector (`@google-cloud/cloud-sql-connector`) or equivalent supported Cloud SQL mechanism, automatic IAM database authentication and `pg` pool. Drizzle receives the same standard driver interface in either case. Retain and close connector/pool resources correctly and reuse a pool per process.

Use separate production PostgreSQL identities for the web runtime (ordinary application DML) and migration job (schema/DDL authority). Provision Cloud SQL IAM database users and permissions, enable IAM database authentication, and account for actual PostgreSQL schema ownership, grants, default privileges and initial admin/bootstrap operations. Cloud IAM login alone does not grant table access. Document human-run bootstrap steps if SQL grants or a first migration require them. Do not store a production database password or service account key in the repository, CI secrets or state.

## 9. File storage and provider boundaries

Use one private, regional GCS application bucket, with uniform bucket-level access and public access prevention. Keep the infrastructure state bucket separate. The user's logical file root corresponds to a top-level object prefix based on immutable user ID (for example `<user-id>/music/demo.wav`). GCS is the authoritative source of file contents, names and listings; PostgreSQL is the source of user accounts, access rules and issued credential metadata. Do not mirror the entire filesystem into PostgreSQL or introduce an object-event indexing pipeline.

Do not confuse simulated directories, managed folders and objects with trailing-slash names. Provide intuitive directory navigation and file paths, without requiring filesystem semantics that object storage does not support. Define handling of empty directories consistently. Validate paths centrally: no traversal, ambiguous encodings, unsafe separators or access outside an owner's prefix. Do not silently normalize distinct external object keys into the same path. Any limitations on filenames should be documented, including how externally uploaded objects are handled. File names and object metadata are untrusted inputs.

### 9.1 Two independent replaceable adapters

**Object storage adapter:** wrap `@google-cloud/storage` in a thin typed, application-oriented interface. Use native GCS SDK credentials from Cloud Run's service identity (ADC), not HMAC keys for Nuxt itself. Keep the storage-specific calls out of authorization and UI code. Suggested operations: list with prefix/delimiter and pagination, stat, read stream (including byte ranges), initiate resumable upload, delete, copy/move, and write where needed for server/test setup. Avoid loading large files entirely into memory. Standardize errors and relevant metadata. A future S3 implementation could use `@aws-sdk/client-s3` with a custom endpoint, but do not implement unused providers now.

**Credential provider:** a separate swappable provider-specific module handles user storage provisioning, external credential creation, rclone configuration rendering and revocation. Application code should call stable typed operations such as `ensureUserStorage(userId)`, `issue(userId)` and `revoke(userId, externalId)`. Return the opaque provider credential identifier and one-time rclone config. The UI, DB record shape and call sites must not depend on GCP-specific HMAC response fields. Provider-specific details may be stored if necessary as nonsecret metadata. No future provider implementation is required.

### 9.2 Dynamic user provisioning and external credentials

Users must be able to create and download rclone config files giving direct read/write/list/delete access to **only their own directory**. Each issued configuration should have its own independently revocable credential, with a human-readable label/device name. Users can list their issued credentials and revoke them in the website.

For GCS, the intended implementation is a dedicated service account per user, a managed folder at the user's top-level prefix, a folder-scoped object access IAM binding, and one HMAC key per issued credential. Use the GCS S3-compatible XML API and rclone's GCS S3 provider configuration if supported. An rclone alias scoped to the folder can make commands intuitive, but it is not the security boundary. The provider IAM policy must enforce isolation even if the user edits the config or directly calls the storage API. Do not grant bucket-wide listing/access merely to get rclone working.

**User resources are dynamic application state.** Do not encode Alex, Daniel, user-specific folders, service accounts or HMAC keys in OpenTofu. Nuxt creates these resources as needed; lazy provisioning on first use is a reasonable choice. Make provisioning retry-safe and avoid races/duplicate identities. Derive all provider identifiers from trusted server-side user IDs, and account for provider naming constraints. Handle partial failure and cleanup of orphaned credentials, quota/limits and eventual IAM/key propagation. Never return a successful issuance or revocation before the relevant provider operation succeeds.

The Nuxt runtime may have project-wide HMAC key management and service account creation permissions for V1, plus management of folders/IAM and file objects on the application bucket. This broad privilege is an explicitly accepted simplicity trade-off. Candidate roles are `roles/storage.hmacKeyAdmin`, `roles/iam.serviceAccountCreator`, `roles/storage.folderAdmin` and `roles/storage.objectUser`; verify actual permissions and supported API operations. Do not add unrelated project-wide Storage Admin, Owner or project IAM Admin permissions unless a serious blocker is discussed. Do not give end users these runtime privileges.

**Security boundary:** a compromised Nuxt runtime with project-wide HMAC management could potentially mint storage credentials for other eligible service accounts in the project, including identities that access infrastructure state. Application logic cannot protect against a fully compromised server. Daniel accepts this risk for V1; keep other privileges scoped, avoid unnecessary broad roles and protect the server accordingly. If restrictions such as an organization policy prevent credential creation, or actual GCS folder/HMAC/rclone isolation is not feasible as designed, report the issue before relaxing user isolation or changing providers.

### 9.3 Credential records

Suggested table `storage_credentials`:

| Field | Purpose |
| --- | --- |
| `id` | Internal primary key |
| `user_id` | Owner, foreign key to user |
| `label` | User-visible device/configuration name |
| `provider` | e.g. `gcs` |
| `external_id` | Opaque provider credential ID, e.g. HMAC access key ID |
| `created_at` | Issuance timestamp |
| `revoked_at` | Nullable revocation timestamp |

Optional status fields or nonsecret provider metadata may help recover partial failures. Use suitable uniqueness and FK constraints. Store only identifiers and metadata, **never the HMAC secret or generated rclone config in PostgreSQL, OpenTofu state, logs or Git**. Deliver the config once as a sensitive download; lost configs must be replaced. Revocation must actually disable/delete the provider credential, not just update the DB. Verify that users cannot revoke or inspect credentials belonging to someone else. Direct rclone read/write rights apply only to the user's own files, independent of application publication/share rules.

## 10. Authorization and file access rules

### 10.1 Core model (firm requirement)

| Actor | Read | Write/create/replace/move/delete |
| --- | --- | --- |
| Owner | Always, for own files | Always, for own files |
| Anonymous visitor | Winning rule is public | Never |
| Other authenticated user | Winning rule is public, or shared with that user | Never |

Only the owner can manage access rules and external credentials for their filesystem. There is no application administrator bypass. Nuxt's infrastructure-level access to the entire bucket does not authorize an individual API caller to access other users' files. All routes must perform server-side authorization, including listing, reading, range requests, upload initialization, file management and credential management. Avoid leaking private filenames, metadata or directory contents through listing endpoints or errors.

### 10.2 Rule syntax and resolution

Use path-based hierarchical rules, not glob expressions or regular expressions. No separate match-type column is necessary:

- `""` represents the root and matches all paths in that user's filesystem.
- A path ending with `/` matches the directory prefix and all descendants.
- A path not ending with `/` matches exactly that file path.

Visibility is `private`, `public` or `shared` (the latter names a specific set of other users). A rule does not change write permissions. Default visibility is private when no rule matches. Among matching rules, **the longest matching path wins**, entirely replacing inherited visibility and shared-user lists. Rules are not additive; no priority or ordering UI is needed. Directory boundaries must be respected: `music/` must not match `music-backup/`.

Example:

| Rule path | Visibility |
| --- | --- |
| `music/` | Public |
| `music/unreleased/` | Private |
| `music/unreleased/preview.mp3` | Public |
| `music/collaboration/` | Shared with selected users |

Thus `music/song.mp3` is public; `music/unreleased/master.wav` is private; `music/unreleased/preview.mp3` is public despite the private parent. A user not named in the collaboration rule cannot read files covered by that rule. Any unruled path remains private.

Rules intentionally attach to paths, not object identities or versions. Replacing a file at a public path via rclone publishes its replacement. Renaming/deleting an object does not automatically rename/delete rules. Make this behavior understandable in the UI. No conflict resolution/locking/concurrency management beyond normal storage behavior is required for V1.

### 10.3 Suggested relational model

`file_access_rules`: `id` (PK), `owner_id` (user FK), `path` (non-null relative path), `visibility` (enum). Unique `(owner_id, path)`.

`file_access_rule_users`: `rule_id` (FK), `user_id` (FK); composite primary key. The join table represents allowed readers for a shared rule. Use the real Better Auth user ID type and suitable FK deletion behavior.

Do not add DB triggers just to enforce the shared-user invariant in V1. When updating rules, use a transaction to remove attached readers for public/private visibility and replace the reader set for shared visibility. Ignore reader records unless the winning rule is shared so inconsistent records cannot grant unintended access. A straightforward typed pure rule resolver and in-memory evaluation of the relevant owner's rules are sufficient at this scale.

Implement the read-only sharing model and a simple access-rule management UI in V1; no separate collaborative filesystem, group/role system, cross-user write sharing or direct cloud IAM grants for shared files.

## 11. File operations, direct uploads and API design

Provide a simple authenticated file browser: navigate directories, list files, upload one or multiple files, open/download files, rename/move, delete, manage visibility rules and external rclone credentials. Show appropriate errors and upload progress; keep visual design basic. Shared/public file access uses the same authorization model as the public file routes. No in-browser file editor, custom media player or rich media processing is needed.

### 11.1 All uploads go directly to object storage

**One upload pipeline for every file, including replacement uploads.** Nuxt authorizes and initializes uploads but does not proxy file bytes. This avoids default Cloud Run HTTP/1 request size limitations and allows large audio files. Use GCS server-initiated resumable upload sessions (a session URI is a bearer capability, not necessarily a signed URL). The client sends `PUT` requests to the session URI and supports resumable/chunked transfers and retries as appropriate. One session per file, with a batch initialization endpoint supporting multiple selected files. An existing object path can be replaced with the same pipeline. There is no separate multipart upload endpoint, no Nuxt file-body PUT endpoint, and no required upload-completion DB record/API in V1.

Suggested `POST /api/files/upload-sessions` request: a list of relative paths and metadata (size, content type); response: corresponding upload session descriptors. Validate all input and ownership; construct the storage key from the session's user ID, never a client-selected owner. Authorize only the requested object. Use HTTPS in production, bounded batches/parallelism, and avoid logging or persisting sensitive session URIs. Session URIs may remain usable until expiry/cancellation; treat them as secrets and document this behavior. Do not expose general storage credentials to the browser.

Configure and test CORS and actual browser upload behavior, including the correct `Origin` during GCS session initiation and browser-reachable emulator URLs. Use the same logical direct-upload workflow locally. Refresh listings after upload; object storage remains the source of truth. If emulator limitations prevent the intended workflow, investigate and discuss rather than silently proxying uploads through Nuxt or mocking the provider.

### 11.2 Suggested API surface (names flexible)

| Method and route | Purpose |
| --- | --- |
| `GET /api/files` | List own files/directories (or authorized listing where supported) |
| `POST /api/files/upload-sessions` | Initialize one or many direct uploads, including replacements |
| `DELETE /api/files/[...path]` | Delete own file |
| `POST /api/files/move` | Rename/move own file (copy/delete as appropriate) |
| `GET /api/access-rules` | List own rules |
| `POST /api/access-rules` | Create own rule |
| `PATCH /api/access-rules/:id` | Update own rule and readers |
| `DELETE /api/access-rules/:id` | Delete own rule |
| `GET /api/credentials` | List own issued credentials |
| `POST /api/credentials` | Issue credential and deliver one-time rclone config |
| `DELETE /api/credentials/:id` | Revoke own credential |
| `GET /u/:username/[...path]` | Stable authorized user-file URL, including anonymous public access |

Use the canonical username-based file URL for all file reads, including the owner's authenticated reads; a separate file-content GET API is unnecessary. Do not add file editing or save endpoints. Use consistent validated DTOs and appropriate HTTP errors. A missing/unauthorized non-owner file may return 404 to avoid disclosing existence. Do not return private listings or raw GCS URLs. If HEAD is supported, apply the same access and response policies. Keep all permission checks server-side, including those for state-changing requests; protect authenticated mutation endpoints against cross-origin abuse.

## 12. File serving, native playback and caching

Unlike uploads, **all website file downloads and reads are streamed through Nuxt**, not via signed GET URLs. Signed GET URLs could remain usable after a file becomes private. Every request must resolve the user/path and evaluate the current PostgreSQL access rule before retrieving the object. Permission changes apply to subsequent requests; they cannot undo bytes already downloaded or interrupt all existing streams.

Return the actual file at `/u/:username/<relative-path>` rather than a custom media viewer page. The browser can natively display images, plain text and supported audio/video codecs. The file browser can simply link to this URL. The website provides file management and native browser viewing, not file-content editing. Uploaded text and Markdown files are served as plain text, not treated as website content. Do not implement audio/video players, waveforms, transcoding, HLS, thumbnails or media jobs.

### 12.1 Streaming and byte ranges

Stream content from GCS without buffering large objects in memory. Support HTTP byte ranges for native audio seeking, including valid `206 Partial Content`, `Content-Range`, `Content-Length`, `Accept-Ranges: bytes`, and appropriate handling of unsatisfiable ranges (`416`) and unsupported/malformed range forms. Authorize every range request. Test range semantics and native playback using real browser-supported fixtures. Avoid blindly forwarding GCS response headers or user-specified metadata that changes content interpretation.

### 12.2 Safe inline MIME allowlist

Use a centralized server-controlled allowlist for inline content. Include common music/audio formats; support viewing/playback natively where the browser can handle them. Suggested mappings:

| Extensions | MIME type |
| --- | --- |
| mp3 | `audio/mpeg` |
| wav | `audio/wav` |
| flac | `audio/flac` |
| aac | `audio/aac` |
| m4a | `audio/mp4` |
| ogg, oga, opus | `audio/ogg` (appropriate codec/container mapping) |
| aif, aiff | `audio/aiff` |
| mid, midi | `audio/midi` |
| mp4, webm | appropriate `video/*` type |
| png, jpg, jpeg, gif, webp, avif | appropriate image MIME type |
| txt, md, csv | `text/plain` (safe text, no Markdown/HTML rendering of uploaded files) |

The agent may refine mappings or add ordinary safe audio formats. Native browser support varies by codec/platform; unsupported formats should remain downloadable. DAW project files, HTML, SVG, JS, XML, unknown types and all other formats outside the inline allowlist must be forced downloads. Do not treat user-supplied Content-Type or file contents as trusted. For downloads use `application/octet-stream`, `Content-Disposition: attachment` with a safely encoded filename, `X-Content-Type-Options: nosniff`, and restrictive CSP such as `sandbox; default-src 'none'`. For inline types use fixed safe MIME types, `Content-Disposition: inline` and `nosniff`; avoid interpreting user files as executable content. Review same-origin serving security and do not inject untrusted user HTML in Vue. A separate file origin is not required in V1 unless a serious security issue is identified.

**No caching of user files:** return `Cache-Control: no-store` on permission-controlled file responses (including public files, partial responses, and appropriate error responses). Avoid Nitro caching, CDN caching and service-worker caching of these routes. Access decisions must not be stale. The bucket stays private even for files published by application rules.

## 13. Production infrastructure and delivery

Prepare OpenTofu and GitHub Actions for the following architecture, but **do not provision or deploy any of it**. The first real cloud operation is performed by Daniel after reviewing the local application and infrastructure code.

```text
Developer / GitHub Actions -- OIDC or local ADC --> GCP
                                                    |
                                    GCS OpenTofu state bucket
                                    Artifact Registry (OCI images)
                                                    |
Client domain -- native domain mapping / HTTPS --> Cloud Run Nuxt service
                                                    |       |
                                                    |       +--> Secret Manager
                                                    |
                                          IAM-authenticated Cloud SQL
                                                    |
                                          Cloud Run migration job

Browser uploads --> per-object resumable session --> private GCS file bucket
Browser reads   --> Nuxt permission check ---------> private GCS file bucket
rclone          --> user-scoped HMAC credentials --> user's managed folder
```

### 13.1 Initial resource configuration

The following sizing is an agreed starting point, not an immutable capacity specification. Confirm availability and current pricing before Daniel provisions anything. Keep sizes and relevant settings easy to change in OpenTofu.

| Resource | Initial configuration |
| --- | --- |
| Project | Existing client project `alex-haase-website` |
| Region | `us-central1`, co-locate compute, database and file storage |
| Cloud Run service | Standard Docker image; request-based billing, min 0 instances, max initially 3, 1 vCPU, 512 MiB–1 GiB memory |
| Cloud SQL | PostgreSQL, Enterprise edition, single-zone `db-f1-micro`, 10 GiB SSD, disk auto-resize, automated backups |
| PostgreSQL pool | Small, e.g. max 3 connections per application instance; account for jobs, admin and overlapping revisions |
| Cloud Run migration job | Same immutable image as app, migration command, single task, bounded retries/timeout, separate identity |
| Application bucket | Private regional GCS, uniform bucket-level access, public access prevention, managed folders |
| State bucket | Dedicated private versioned GCS bucket, restricted access and deletion protection |
| Container registry | Regional Artifact Registry, Docker repository |
| Secret Manager | One Better Auth secret, with scoped access |
| DNS/HTTPS | Native Cloud Run domain mapping, managed certificate; no load balancer or Cloud CDN |
| Budget | Initially $25/month project-scoped, alerts at approximately 50%, 80%, 100% |

Expected near-idle monthly infrastructure cost discussed was roughly $10–12, principally the continuously running Cloud SQL instance and its disk, assuming free-tier allowances and no significant traffic. This is an estimate, not a guaranteed bill. Cloud SQL does not scale to zero; shared-core tiers have no Cloud SQL SLA. Secret Manager is expected to be within its free allowance for this one secret. Storage, backups, retained/deleted object versions, logging, public file egress, Artifact Registry and active compute can add charges. Keep the architecture simple: no custom storage monitoring, quotas, storage dashboards or alerts for V1. A GCP billing budget is an alert, **not a hard spending cap**. Ordinary service scaling limits and the budget are sufficient initial cost controls. Standard object soft-delete/versioning with sensible retention is a reasonable protection against accidental rclone deletion; document any chosen setting and costs.

### 13.2 Infrastructure ownership and permissions

Provision static resources through OpenTofu, including application bucket IAM, runtime identities, registry, database, job, Cloud Run configuration, domain mapping, required API enablement and audit logging. Separate foundational/bootstrap resources (state bucket, federation, privileged CI identities) from the ordinary production stack so the normal lifecycle cannot accidentally destroy them or rewrite its own trust policy.

Use dedicated identities for the GitHub plan workflow, GitHub apply workflow, GitHub application deployment workflow, Nuxt runtime and migration job. Give each the necessary permissions, not blanket project ownership. Keep the deploy account scoped to publishing images and deploying the existing service/job, including attaching the relevant runtime identities. An account that can deploy arbitrary code under a runtime identity has indirect access to that identity's capabilities; account for this when protecting branches and workflows. The plan identity may need write permissions for state locks; restrict these to the backend rather than cloud resource changes. The apply identity must not be able to modify its own federation trust or other foundational privileges where practical.

The Nuxt runtime uses ADC from its attached service account for GCS and Cloud SQL, including the broad credential management permissions explicitly accepted in section 9. It has access to the specific Better Auth secret, not project-wide secrets. User service accounts are created dynamically by the application, and only receive scoped access to their individual folders. No hard-coded users or dynamic user-issued credentials in OpenTofu.

Configure database connectivity without exposing PostgreSQL to arbitrary internet clients or requiring GitHub runners to connect directly. Use supported Cloud SQL connector settings, IAM authentication and appropriately scoped roles (`roles/cloudsql.client`, `roles/cloudsql.instanceUser` as applicable), with PostgreSQL grants handled separately. Keep the design economical; avoid introducing a paid networking service solely for theoretical security without discussing it. Verify that the selected connector and Cloud Run configuration support the database connectivity chosen.

### 13.3 Audit logging (required)

Enable Cloud Storage Data Access audit logs, including `DATA_READ`, `DATA_WRITE` and `ADMIN_READ` as appropriate, through the project IAM audit configuration for `storage.googleapis.com`. Admin Activity logging is already provided by GCP. The audit configuration may be project-wide; document how to filter for the user-files bucket in Logs Explorer. No custom storage monitoring is required.

Direct rclone operations should be attributable to the individual user's storage service account where Google provides identity information; website-mediated operations will appear under the Nuxt service account, not necessarily the Better Auth user. Verify actual coverage for the chosen HMAC/XML API operations and document limitations, rather than promising that every request is captured or attributed. Do not log credential secrets, session URIs or auth secrets. Audit logging itself may incur charges.

### 13.4 Secret handling

Only `BETTER_AUTH_SECRET` is currently expected to require Secret Manager. Generate a stable, high-entropy value and have Daniel populate the secret version out of band using a safe human-run command. OpenTofu should create the secret resource and its access binding, but not manage the secret payload in state. Cloud Run injects it as an environment variable (prefer an explicit version); no Secret Manager SDK is needed in Nuxt. Initial deployment must account for the resource existing before its value is set and the app references that value. Document rotation/redeployment implications.

Use ordinary configuration or GitHub variables for nonsecret identifiers, URLs, region, bucket and database names. Do not store permanent cloud service account keys in GitHub, in Docker images or in the repository. External user-issued HMAC secrets are the deliberate exception for users' rclone clients only; they are not the application or CI identity.

### 13.5 Local administration and remote state

Both Daniel's local OpenTofu CLI and GitHub Actions must operate on the same production configuration and same GCS backend. Use GCS native state locking and bucket versioning. Restrict access, prevent accidental deletion, and do not expose state or saved plans publicly. Consider state/plan encryption where practical; treat plans as sensitive even when no plaintext secrets were intentionally included.

The first state bucket and federation setup cannot depend on an already working remote backend or GitHub identity. Provide an explicit human-run bootstrap runbook. The initial bucket may be created with `gcloud storage buckets create` and configured with versioning and uniform access; alternatively use a suitable bootstrap module with local state and an intentional migration to remote state. Avoid dual management of the same resource. Document which resources are bootstrapped manually and which are subsequently managed by OpenTofu, including any imports that Daniel must perform.

Local administration uses Daniel's configured CLI identity and Application Default Credentials. `gcloud auth login` alone does not establish ADC for OpenTofu; document `gcloud auth application-default login` and quota project selection if needed. All human-run commands must explicitly target this project. Do not assume the client project already has billing enabled, the required APIs enabled, a verified domain or any specific organization policies. Verify only via authorized read-only inspection if helpful, otherwise list prerequisites for Daniel.

### 13.6 GitHub OIDC / Workload Identity Federation

Use GitHub Actions OIDC with GCP Workload Identity Federation and service account impersonation. Use short-lived credentials; do not upload a service account JSON key. Configure immutable repository/owner IDs and appropriate repository, branch and workflow restrictions, and use `id-token: write` only on jobs that need cloud authentication. Pin compatible action/provider versions; prefer immutable action revisions for privileged workflows where practical.

The GitHub repository is client-owned and already exists. Restrict production federation to this repository and protected `main` (and specific workflows where appropriate), so a test job or unrelated workflow cannot obtain the apply identity. Document setup of required branch protections and GitHub variables for Daniel to perform; do not modify settings yourself.

### 13.7 Four workflows, separate infrastructure and application delivery

| Workflow | Trigger | Behavior |
| --- | --- | --- |
| CI | Pushes and pull requests | Lint, type-check, build, Playwright against isolated Compose stack, OpenTofu format/validation without live backend |
| OpenTofu plan | `workflow_dispatch` only | Authenticate with plan identity, generate and display a plan, optionally save protected plan artifact |
| OpenTofu apply | Separate `workflow_dispatch` only | Authenticate with apply identity and apply the selected infrastructure revision/plan |
| Application deploy | Successful checks for main commit; optional explicit manual release | Publish tested Docker image, run migrations, deploy app revision |

The plan and apply workflows must be independently and manually initiated. Do not make successful plans automatically trigger applies, and do not depend on GitHub Enterprise required-reviewer features. Manual dispatch is an intentional operational control, not enforced independent approval. Keep the process simple. Prefer applying the exact reviewed plan if it can be securely and conveniently transferred between the separate workflows; otherwise explicitly document that apply re-plans the selected commit and may differ from the earlier plan. Do not obscure this distinction. Protect sensitive artifacts and keep retention short.

An application release does not run OpenTofu. OpenTofu owns Cloud Run infrastructure/configuration; CD owns the deployed service and migration job image versions. Ensure later infrastructure applies do not accidentally revert image releases (e.g. targeted `ignore_changes` for the image fields on both service and job). Avoid concurrent infrastructure applies and app deployments, including local applies; use a shared GitHub concurrency group and document the human coordination needed for local operations. Preserve deployment order and avoid deploying stale commits over newer ones. GitHub Actions must not receive production credentials for ordinary pull-request tests.

Handle the initial image/bootstrap dependency explicitly: the registry must exist before the first image is published, and Cloud Run resources need a valid image. Provide a phased, understandable human-run first-release sequence instead of assuming all resources already exist. Include prerequisites for IAM database users, SQL grants, the secret value and custom domain verification. The agent only prepares this sequence and never executes it.

### 13.8 Automatic migrations on each application release

Use a Cloud Run Job as the managed equivalent of `docker run --rm <release-image> <migration-command>`. It is not a persistent server or another always-running service. It has no public HTTP endpoint. It runs the same release image with a different command and exits when the migration is finished.

Deployment sequence:

1. Run all required CI checks for the exact commit.
2. Build and publish the release image in Artifact Registry, preferably promoting the tested image rather than rebuilding. Use immutable image digests for deployment.
3. Update the migration job to the release image and execute it, waiting for its successful completion. Apply all outstanding committed SQL migrations; Drizzle tracks which ones already ran. Do not generate new migrations here.
4. Only after migration success, deploy that same image to the Cloud Run web service. A failed migration must prevent release of the new application revision.

Do not SSH into a running web container or migrate on each instance startup. The job connects to PostgreSQL with its migration identity and does not require the runner to connect to the DB. Document how to inspect migration logs, retry safely, and roll back application revisions. Schema migrations should remain compatible with the previous app revision while deployments overlap; reverting an app image does not revert a DB migration. Review potentially destructive migrations before merging them. A failure is not a guarantee that the database was unchanged.

### 13.9 Custom domain and client handoff

Use **native Cloud Run domain mapping** in V1, with Google's managed HTTPS certificate, in the selected supported region. Daniel explicitly accepts the preview/limited-availability status and potential latency; no global load balancer, dedicated static IP, CDN, Firebase Hosting or extra routing service initially. Prepare the OpenTofu domain mapping resource and output the required DNS record data where practical. Keep the domain configurable; the exact canonical host has not been confirmed. `alex-haase.com` is a plausible example from the signup address, not a confirmed deployment setting.

The client retains their existing registrar and DNS provider. Document domain ownership verification, the A/AAAA/CNAME records actually returned by Google, certificate provisioning and verification of HTTPS. Do not invent static IPs or alter unrelated DNS records, especially MX and email verification TXT records. Configure Better Auth URL/trusted origins and GCS upload origin handling consistently with the canonical site URL. If the default `run.app` URL remains accessible, avoid inadvertently exposing alternate-origin auth behavior. No cache should be introduced for user file responses.

A future migration to an external Application Load Balancer with a static IP and managed HTTPS should be possible without changing app code, usernames, files, database or external credentials; this is not a V1 implementation task. If native mapping is unavailable or blocked by policy/verification, discuss the issue before changing architecture.

The GCP project and GitHub repository are already client-created; preserve that ownership. Keep the project self-contained and avoid dependencies on Daniel's personal accounts or infrastructure. Document how the client retains administrative access, billing responsibility, DNS access and CI operation if Daniel is removed. If billing or organization ownership later changes, review inherited policies, budgets and IAM; if the repository is transferred, review the federation trust. Do not transfer ownership or change billing yourself. Ensure the handoff documentation allows another authorized developer to operate both the application and OpenTofu without depending on Daniel's local credentials.

## 14. Testing strategy and emulator investigation

### 14.1 Testing principles

Use Playwright for thorough end-to-end coverage of **every application flow that can be tested faithfully in the local environment**. Do not mock application APIs, auth sessions, DB queries, storage responses or credential services. Test actual application behavior using the browser and real HTTP API calls. The GCS emulator is an explicitly accepted infrastructure substitute, not a license to fabricate missing security behavior. Use Vitest for particularly useful pure functions (permission resolution/path validation) where worthwhile, without replacing or unnecessarily duplicating E2E coverage.

Run Playwright against the Docker Compose test stack, ideally using the production Docker build. Ordinary automated CI must require no GCP credentials and cannot mutate live resources. Make local and CI commands repeatable and document prerequisites. Keep the test environment separate from persistent development data, using its own Compose project, DB and bucket/volumes. Bind exposed services appropriately (local-only where possible). Use explicit safety checks before any destructive test reset.

### 14.2 Strongly typed test fixtures and isolation

Playwright's Node test runner can read and modify PostgreSQL and object storage directly. Reuse the application's Drizzle schemas, `pg`/Drizzle client factory and object storage adapter; do not introduce Kysely or maintain duplicate schemas just for tests. When independently verifying raw storage behavior, use the actual `@google-cloud/storage` client against the emulator. Expose these clients through typed custom Playwright fixtures; worker-scoped connection pools and cleanup are sensible choices. Shared client modules should be usable outside Nuxt runtime and accept explicit test config.

Use direct DB/storage operations for setup, cleanup, edge-case preparation and assertions. Exercise actual application actions through the UI or HTTP API rather than bypassing the functionality under test. For example, seed a file in the bucket, publish it through the app, then check the actual DB rule and anonymous HTTP response. Also verify actual persisted contents after a browser direct upload.

Use a Playwright setup project (or equivalent once-per-run orchestration) to reset the isolated DB/bucket and ensure migrations are applied before dependent tests run. **Do not clear the shared database/bucket in per-worker `beforeAll` hooks**, which can run multiple times or on worker restart. Create new uniquely named users/email addresses for each test or fixture; tests involving sharing create multiple independent users. Immutable user prefixes naturally isolate object data. No global mutable shared user/session state. Keep retries/parallel runs safe, close clients and clean up test environments. Use actual account registration/login rather than mocked authentication.

Relax production registration restrictions explicitly in the test environment so fresh users can be registered. Test normal auth thoroughly. Do not build a second full automated suite solely for the production two-email allowlist; cover its production behavior through a short documented manual checklist.

### 14.3 Empirically investigate `fake-gcs-server` before assuming parity

Start the pinned emulator locally and compare observed behavior to official GCS and rclone documentation. Investigate both positive and negative cases. Do not use the live project to perform these experiments.

| Capability to probe | What to verify |
| --- | --- |
| Native SDK | Bucket initialization, list/pagination, metadata, read/write, copy/move, delete, ranges |
| Browser uploads | Server-initiated resumable sessions, browser-reachable URI, CORS, PUT, partial/chunked upload, overwrite, retries, multiple files |
| Managed folders | Creation, policy attachment, correct prefix boundaries |
| Service accounts and HMAC | Creation/issuance APIs, S3/XML endpoint, valid/invalid authentication, revocation |
| Real rclone | Generated config, list/read/write/overwrite/delete, sync, larger/multipart files |
| Isolation | Wrong user prefix, bucket-root listing and unrelated bucket access are denied; invalid/revoked credentials fail |

`fake-gcs-server` documents that its signed-URL support does not validate signature and expiration parameters. Its fidelity for IAM, HMAC administration, managed folders, S3/XML operations and revocation is not established. A successful data operation on an unauthenticated emulator is not evidence of real credential isolation. rclone can be invoked from Playwright using Node's `execFile` or similar with a temporary config and isolated test files; use this where the emulator faithfully supports the required behavior. A native GCS rclone backend may be useful for diagnosing interoperability but is not equivalent to the intended HMAC/S3 credential flow.

If the emulator supports a capability, cover it with real local E2E tests. If it cannot enforce the relevant production semantics, document the tested version, commands, expected vs observed behavior, and why that case cannot be tested faithfully. Add the corresponding manual test to `docs/manual-tests.md`. Do not add a mock credential provider, fake authorization enforcement, or an elaborate extra suite just to claim coverage. For unsupported credential functionality locally, disable/unavailable-state handling is acceptable only if honest and explicit; implement the real production provider code and document the unverified flow. If an emulator gap prevents a core application flow (e.g. the actual direct upload pipeline) or requires a meaningful architectural change, discuss alternative strategies with Daniel before proceeding. Do not provision a cloud test project yourself.

### 14.4 Required E2E coverage (as feasible without mocks)

Use the following as an acceptance matrix rather than a required test-file layout. Include positive and negative cases, not just happy paths.

| Area | Coverage |
| --- | --- |
| Authentication | Registration in enabled local/test mode, login, wrong credentials, logout, sessions, protected API rejection, duplicate email/username, invalid input |
| User identity | Username validation/uniqueness, correct username-to-owner resolution, immutable storage prefixes, separate users' data |
| Content | Repository Markdown displayed correctly by Nuxt Content in the production build |
| File browser | Navigation, listing, empty state/directories, correct object metadata, isolation of listings |
| Direct uploads | Single and multiple files, large/chunked transfers where supported, overwrite, failure/retry, actual bytes in storage, no file body sent to Nuxt |
| File management | Move/rename, deletion, missing files, invalid paths, denied cross-user writes |
| Default access | Private by default, owner reads, anonymous denial |
| Public access | Public path readable anonymously, more specific private override, public exact-file exception |
| Shared access | Selected reader allowed, other users and anonymous denied, selected reader cannot write or change rules |
| Rule resolution | Root rule, exact and directory rules, longest matching path, sibling prefix boundaries, full replacement of inherited readers, deletion and immediate permission changes |
| Rule data integrity | Unique owner/path, transactionally updated shared readers, public/private rules ignore/remove readers |
| API security | Unauthenticated protected routes, path traversal and encoding edge cases, crafted cross-user identifiers, unauthorized rule/credential operations, appropriate errors |
| File serving | Correct bytes/headers, native browser display/playback, safe inline MIME handling, forced downloads for active/unknown formats, no trusting user MIME metadata |
| Ranges | Full and partial audio responses, seeking, invalid/unsatisfiable ranges, authorization on every request |
| No caching | `no-store` on public/private/shared and partial responses; previously public files denied on subsequent requests after change |
| Credentials | Real issue/download/list/revoke and rclone interoperability/negative security tests to the extent faithfully supported by emulator; manual tests for remaining gaps |
| Migrations | Fresh local DB migrates successfully using release migration runner, repeated execution with no pending migrations works |

CI runs the Playwright suite automatically on pushed commits and pull requests, using isolated Compose resources and the actual app. Retain test reports, screenshots and failure traces as appropriate (avoid persisting secrets/config files). Release only a successfully tested commit. A passing test suite must not hide skipped essential coverage: document all unsupported/manual cases and report them at handoff.

### 14.5 Manual test documentation

Create and maintain `docs/manual-tests.md` with short, reproducible test procedures, prerequisites, expected results, and the reason each test is manual. This is the agreed approach to small production-only auth and emulator limitations. It is not a substitute for automating feasible local flows.

Include at least the following checks, adjusted based on the emulator investigation:

- Production signup restrictions: Alex's email allowed; Daniel's email allowed; an unrelated email rejected via the actual server endpoint; unrestricted registration disabled in real deployment. Use controlled onboarding or disposable approved test data; document the lack of proof of email ownership. Do not create production accounts as the agent.
- Real GCS/rclone: issue config, list/read/upload/overwrite/delete, sync, test wrong-user prefix and bucket-root listing, attempts to access other buckets (including infrastructure state must be denied; do not read state contents), invalid key denial, revoke credential and verify subsequent access denied after documented propagation. Test actual config rather than trusting alias path restrictions.
- Production upload session/CORS and browser file transfers: complete a direct upload and overwrite, check session security and relevant browser behavior.
- Cloud infrastructure smoke checks: OIDC federation, IAM SQL authentication, migrations and ordinary DML, HTTPS/custom domain and audit logs. Keep these short and useful. Include audit log attribution/coverage limits and expected costs if relevant.

Any manual checks against real cloud resources are to be performed by Daniel or his client after authorized provisioning. The coding agent may document commands and expectations but may not run them. Mark cloud checks as not yet executed at the initial handoff.

## 15. Explicit V1 exclusions

Keep scope lean. Do not add the following unless a serious requirement blocker is discussed and Daniel agrees:

- Kubernetes, VMs, separate microservices or credential broker, multi-cloud infrastructure implementations, or separate cloud test infrastructure.
- Load balancer, Firebase Hosting, CDN, signed GET URLs, or caching of user files.
- Custom storage monitoring, quotas, usage dashboards or custom storage billing alerts. The ordinary project budget and native audit logs are required.
- File locks, sophisticated concurrency control, file-version tracking in PostgreSQL, object-event indexing, or filesystem mirroring into the database.
- In-browser file-content editors, text editing/save APIs, custom CMS or browser-based website content authoring. Website content is edited in committed Markdown; user files are modified externally and uploaded or synchronized.
- Custom media players/viewers, audio waveforms, thumbnails, transcoding or other media-processing pipeline.
- Email verification/delivery, additional auth providers, app administrator roles, group permissions, cross-user write access, or direct IAM access to another user's shared files.
- Arbitrary glob/regex permission matching, rule-order UI, DB triggers for the shared-reader invariant, or a complex policy engine.
- Additional Cursor rules, custom design system, extra ORM, unused storage provider implementations, or application mocks.

## 16. Implementation sequence and handoff

A suggested sequence; adapt as needed while keeping all cloud changes outside the agent's authority.

1. Inspect the authorized repository/workspace if needed, establish the Nuxt scaffold, strict TypeScript/ESLint, selected libraries, single Cursor rule, and local Compose environment.
2. Investigate the emulator early, particularly real browser resumable uploads and rclone/IAM compatibility. Report serious blockers before committing to a materially different design.
3. Implement database schema/migrations, Better Auth, typed authentication wrappers and local/production configuration boundaries.
4. Implement storage and credential adapters, file paths, access-rule logic, user-facing file management, direct uploads, safe streaming and Nuxt Content pages. Implement the real GCP credential provider; do not exercise it against live resources.
5. Build comprehensive local Playwright coverage, strengthen negative/security cases, and add manual tests for documented unsupported behavior.
6. Prepare Docker production image, migration runner, CI/CD workflows, OpenTofu modules and human-run bootstrap/deployment instructions. Infrastructure can be prepared concurrently but must not be applied.
7. Run final local verification, fix failures, document actual limitations and hand off the repository changes plus commands for Daniel.

### 16.1 Definition of done

Before completing this implementation, the agent must actually verify the following (not merely define scripts):

- [ ] The complete local development stack starts and is usable through Docker Compose, with clear setup instructions.
- [ ] The production Docker image builds and runs locally; Nuxt Content works and the release migration runner is included.
- [ ] A fresh PostgreSQL database is successfully initialized using committed migrations, and repeated migration execution behaves correctly.
- [ ] TypeScript/Vue type checking passes with the selected strict configuration, and ESLint passes without blanket rule suppression.
- [ ] All feasible application flows in the E2E acceptance matrix have meaningful Playwright coverage against real local services, with no application mocks.
- [ ] All implemented automated tests pass, including useful unit tests if added. Tests are repeatable, isolated, and never contact real cloud resources.
- [ ] The emulator compatibility investigation has been performed; exact limitations and unverified production behaviors are recorded, with a manual checklist. Any serious unresolved issues are discussed with Daniel.
- [ ] OpenTofu configuration is formatted and passes offline/backend-disabled validation; no remote state or infrastructure changes have been initiated. Live plans/applies are explicitly unverified until Daniel executes them.
- [ ] CI, separate manual plan/apply and application deployment workflows are prepared, with appropriate permissions and sequencing. Do not claim live CI/CD or federation is verified unless Daniel has subsequently authorized and performed the checks.
- [ ] Documentation covers local startup, configuration, migrations, tests, architecture, security trade-offs, bootstrap, state, IAM/OIDC, budgets, initial release, custom domain/DNS, ongoing releases and client handoff.
- [ ] No unrelated private repository/project has been accessed; no cloud infrastructure, production data, GitHub settings or remote branches have been modified by the agent.

### 16.2 Final report to Daniel

Summarize the implemented features, local commands and actual verification results (including commands run, test pass/fail counts and any skipped/manual cases). Report discrepancies from this specification, chosen implementation improvements, unresolved issues and accepted security limitations. Provide a sequential human-run bootstrap and deployment runbook with project-specific commands, required confirmations, and costs/risks. Separate read-only inspection commands from mutating commands. Do not automatically execute the runbook, dispatch GitHub workflows, publish images or push to main.

The expected result of this phase is a working, well-tested local application and a reviewable infrastructure/deployment configuration — **not a provisioned GCP environment**.

## 17. Technical reference pointers

Use current official documentation for the selected dependency versions. These links are helpful starting points, not proof that every integration has been tested:

- [Nuxt](https://nuxt.com/docs) and [Nuxt Content](https://content.nuxt.com/docs/getting-started/installation)
- [Better Auth](https://www.better-auth.com/docs), [Drizzle ORM / Kit](https://orm.drizzle.team/docs/overview), [shadcn-vue](https://www.shadcn-vue.com/)
- [Playwright fixtures](https://playwright.dev/docs/test-fixtures) and [setup project dependencies](https://playwright.dev/docs/test-projects)
- [fake-gcs-server documentation and limitations](https://github.com/fsouza/fake-gcs-server)
- [GCS managed folders](https://docs.cloud.google.com/storage/docs/managed-folders), [folder IAM](https://docs.cloud.google.com/storage/docs/access-control/using-iam-for-managed-folders), [HMAC credentials](https://docs.cloud.google.com/storage/docs/authentication/managing-hmackeys), [rclone S3 backend](https://rclone.org/s3/)
- [GCS resumable uploads](https://docs.cloud.google.com/storage/docs/resumable-uploads), [upload protocol](https://docs.cloud.google.com/storage/docs/performing-resumable-uploads), [signed URL distinction](https://docs.cloud.google.com/storage/docs/access-control/signed-urls), [CORS](https://docs.cloud.google.com/storage/docs/cross-origin)
- [Cloud Run Jobs](https://docs.cloud.google.com/run/docs/create-jobs), [Cloud SQL IAM authentication](https://docs.cloud.google.com/sql/docs/postgres/iam-authentication), [Cloud SQL Node.js connector](https://github.com/GoogleCloudPlatform/cloud-sql-nodejs-connector)
- [Native Cloud Run domain mapping and preview caveats](https://docs.cloud.google.com/run/docs/mapping-custom-domains)
- [OpenTofu GCS backend](https://opentofu.org/docs/language/settings/backends/gcs/), [Google GitHub Actions authentication](https://github.com/google-github-actions/auth)
- [GCP budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets), [Cloud Storage audit logging](https://docs.cloud.google.com/storage/docs/audit-logging)
