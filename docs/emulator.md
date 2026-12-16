# fake-gcs-server 1.56.1

Image: `fsouza/fake-gcs-server:1.56.1`.

The investigation used a local process only:

```text
docker run --rm -p 127.0.0.1:4443:4443 fsouza/fake-gcs-server:1.56.1 \
  -scheme http -host 0.0.0.0 -port 4443 \
  -external-url http://127.0.0.1:4443 -public-host 127.0.0.1:4443 \
  -backend memory
```

The client was `@google-cloud/storage` 9 with `{ projectId: 'local-project', apiEndpoint: 'http://127.0.0.1:4443' }`. That version calls `assertUniverseDomain` before every request, which loads Application Default Credentials even when `apiEndpoint` and `STORAGE_EMULATOR_HOST` are set. The emulator client therefore supplies a pass-through `GoogleAuth` so those calls never reach Google.

## What matched the application design

- Bucket create, object save, download, copy, delete, exists, and delimiter listing work.
- Pagination returns a `pageToken`. Prefixes are on the raw response at `prefixes` or `data.prefixes`.
- `file.createResumableUpload()` returns a browser URL on the configured external host, for example `http://127.0.0.1:4443/upload/storage/v1/b/user-files/o?...&upload_id=...`.
- A single PUT with `Content-Range` completes the object. A 300 KiB upload in 256 KiB chunks returns 308 and then 200, and the stored bytes match.
- A cross-origin PUT from a page on `http://127.0.0.1:3001` succeeded in Chromium. The emulator answered the preflight for `PUT` with `content-type` and `content-range`. `Access-Control-Allow-Origin: *` together with `Access-Control-Allow-Credentials: true` did not block that non-credentialed request.
- An empty object can be finished with `Content-Range: bytes */0`.
- Range reads work. An HTTP `Range: bytes=0-9` returned 206. A range on an empty object returned 416 with `bytes */0`.
- A zero-byte object whose name ends in `/` is listed as a directory prefix when the emulator uses the memory backend. The filesystem backend stores object names as paths, so a trailing slash is a directory and the object is not kept. Local Compose uses `-backend memory` for that reason. The memory backend drops objects when the container stops.

## What the emulator does not do

| Check | Observed result |
| --- | --- |
| `POST /storage/v1/projects/local-project/hmacKeys` | 404 |
| `POST /storage/v1/b/user-files/managedFolders` | 404 |
| `POST /v1/projects/local-project/serviceAccounts` | 404 |
| Signed URL validation | Not implemented by this emulator. Unauthenticated JSON and XML reads also succeed, so a successful download does not prove that a credential is isolated. |
| XML `GET /user-files` with a bogus AWS `Authorization` header | 200 `ListBucketResult` |
| Status query `Content-Range: bytes */SIZE` after a partial PUT | The emulator finalized the object early instead of reporting the committed offset. |

Because of the status-query behavior, the browser resumes by resending the last known chunk. It does not send `bytes */size`.

`OPTIONS` on the initiation URL without an `upload_id` returned 403. `OPTIONS` on the real session URL returned 200. Requesting the header `x-goog-resumable` made the preflight fail, so the browser upload sends only `Content-Type` and `Content-Range`.

## What that means for tests

Direct uploads, listings, copies, deletes, and ranged reads are tested against this emulator. Service accounts, managed folders, HMAC keys, and rclone isolation are not. The app uses an explicit unavailable credential provider when `STORAGE_MODE=emulator`. The real Cloud Storage provider remains in the server code and is not called from local tests. Those checks are listed in `docs/manual-tests.md`.
