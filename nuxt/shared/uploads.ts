export const UPLOAD_CHUNK_SIZE = 256 * 1024
export const MAX_UPLOAD_BATCH = 20
/** Cloud Storage allows 10 HMAC keys on one service account. Deleted keys do not count. */
export const MAX_ACTIVE_CREDENTIALS = 10

export function contentRange(start: number, endInclusive: number, total: number): string {
  return `bytes ${start}-${endInclusive}/${total}`
}

export interface UploadSessionRequest {
  path: string
  size: number
}

export interface UploadSessionDescriptor {
  path: string
  uploadUrl: string
}

export interface UploadProgress {
  loaded: number
  total: number
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504])

async function putChunk(
  sessionUrl: string,
  body: Blob,
  headers: Record<string, string>,
  attemptOffset: number,
  total: number,
  onProgress?: (progress: UploadProgress) => void,
): Promise<number> {
  if (!('XMLHttpRequest' in globalThis)) {
    const response = await fetch(sessionUrl, { method: 'PUT', headers, body })
    return response.status
  }
  return await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', sessionUrl)
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.({ loaded: Math.min(total, attemptOffset + event.loaded), total })
      }
    }
    xhr.onload = () => resolve(xhr.status)
    xhr.onerror = () => reject(new Error('The upload connection failed.'))
    xhr.send(body)
  })
}

/**
 * Sends one resumable upload. The client tracks its own offset and resends a
 * failed chunk. fake-gcs-server 1.56.1 treats a status query (`bytes * /size`)
 * as completion, so this client does not send one.
 */
export async function uploadToSession(options: {
  sessionUrl: string
  body: Blob
  onProgress?: (progress: UploadProgress) => void
}): Promise<void> {
  const total = options.body.size
  options.onProgress?.({ loaded: 0, total })
  if (total === 0) {
    const status = await putChunk(options.sessionUrl, new Blob(), {
      'Content-Range': 'bytes */0',
    }, 0, 0, options.onProgress)
    if (status < 200 || status >= 300) throw new Error(`Upload failed (${status}).`)
    options.onProgress?.({ loaded: 0, total: 0 })
    return
  }

  let offset = 0
  while (offset < total) {
    const end = Math.min(offset + UPLOAD_CHUNK_SIZE, total)
    const chunk = options.body.slice(offset, end)
    let status = 0
    let succeeded = false
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        status = await putChunk(options.sessionUrl, chunk, {
          'Content-Type': 'application/octet-stream',
          'Content-Range': contentRange(offset, end - 1, total),
        }, offset, total, options.onProgress)
        if (RETRYABLE.has(status)) {
          await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)))
          continue
        }
        succeeded = true
        break
      }
      catch {
        await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)))
      }
    }
    if (!succeeded) throw new Error(status ? `Upload failed (${status}).` : 'The upload connection failed.')
    if (status === 308) {
      offset = end
      options.onProgress?.({ loaded: offset, total })
      continue
    }
    if ((status === 200 || status === 201) && end === total) {
      options.onProgress?.({ loaded: total, total })
      return
    }
    throw new Error(`Upload failed (${status}).`)
  }
}
