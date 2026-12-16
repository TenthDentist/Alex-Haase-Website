import { Storage, type File, type GetFilesOptions } from '@google-cloud/storage'
import { GoogleAuth, PassThroughClient } from 'google-auth-library'
import type { Readable } from 'node:stream'
import type { AppConfig } from '../config'
import { loadConfig } from '../config'

export interface StoredObject {
  key: string
  size: number
  updatedAt: string | null
  contentType: string | null
}

export interface ListedObject {
  key: string
  size: number
  updatedAt: string | null
}

export interface StorageListPage {
  objects: ListedObject[]
  prefixes: string[]
  nextPageToken: string | null
}

export interface ObjectStorage {
  ensureBucket(): Promise<void>
  list(prefix: string, pageToken?: string): Promise<StorageListPage>
  listAll(prefix: string): Promise<string[]>
  stat(key: string): Promise<StoredObject | null>
  read(key: string, range?: { start: number, end: number }): Promise<Readable>
  createUploadSession(input: { key: string, origin: string }): Promise<string>
  write(key: string, body: Buffer): Promise<void>
  copy(from: string, to: string): Promise<void>
  delete(key: string): Promise<void>
  deletePrefix(prefix: string): Promise<void>
  emptyBucket(): Promise<void>
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'object' && value !== null) return value as Record<string, unknown>
  return null
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function prefixesFrom(response: unknown): string[] {
  const record = asRecord(response)
  const data = asRecord(record?.data)
  return stringList(data?.prefixes ?? record?.prefixes)
}

function pageTokenFrom(nextQuery: unknown): string | null {
  const record = asRecord(nextQuery)
  const token = record?.pageToken
  return typeof token === 'string' && token.length > 0 ? token : null
}

function metadataFrom(metadata: unknown, key: string): StoredObject {
  const record = asRecord(metadata)
  const rawSize = record?.size
  const size = typeof rawSize === 'string' || typeof rawSize === 'number' ? Number(rawSize) : 0
  return {
    key,
    size: Number.isFinite(size) ? size : 0,
    updatedAt: typeof record?.updated === 'string' ? record.updated : null,
    contentType: typeof record?.contentType === 'string' ? record.contentType : null,
  }
}

function statusOf(error: unknown): number | null {
  const record = asRecord(error)
  if (!record) return null
  if (record.code === 404 || record.code === '404') return 404
  if (typeof record.code === 'number') return record.code
  return null
}

function browserUploadUrl(sessionUrl: string, publicEndpoint: string): string {
  const session = new URL(sessionUrl)
  const target = new URL(publicEndpoint)
  session.protocol = target.protocol
  session.host = target.host
  return session.toString()
}

export function createObjectStorage(config: AppConfig = loadConfig()): ObjectStorage {
  if (config.storage.mode === 'emulator') {
    process.env.STORAGE_EMULATOR_HOST = config.storage.apiEndpoint
  }
  const storage = config.storage.mode === 'emulator'
    ? new Storage({
        projectId: config.storage.projectId,
        apiEndpoint: config.storage.apiEndpoint,
        // The current client checks for Google credentials before every request.
        // The emulator has no credentials, so use an auth client that sends none.
        authClient: new GoogleAuth({ authClient: new PassThroughClient() }),
      })
    : new Storage({ projectId: config.storage.projectId })
  const bucket = storage.bucket(config.storage.bucket)

  return {
    async ensureBucket() {
      const [exists] = await bucket.exists()
      if (exists) return
      if (config.storage.mode !== 'emulator') {
        throw new Error(`Storage bucket ${config.storage.bucket} does not exist.`)
      }
      await bucket.create()
    },
    async list(prefix, pageToken) {
      // One storage page per response. Directory markers are omitted, so a page
      // can be shorter than maxResults. The storage token is returned unchanged.
      const query: GetFilesOptions = {
        prefix,
        delimiter: '/',
        autoPaginate: false,
        maxResults: config.deploymentEnv === 'test' ? 2 : 200,
        pageToken,
      }
      const [files, nextQuery, apiResponse] = await bucket.getFiles(query)
      return {
        objects: files
          .filter(file => file.name !== prefix && !file.name.endsWith('/'))
          .map(file => metadataFrom(file.metadata, file.name)),
        prefixes: prefixesFrom(apiResponse).filter(name => name !== prefix),
        nextPageToken: pageTokenFrom(nextQuery),
      }
    },
    async listAll(prefix) {
      const [files] = await bucket.getFiles({ prefix, autoPaginate: true })
      return files.map(file => file.name)
    },
    async stat(key) {
      try {
        const [metadata] = await bucket.file(key).getMetadata()
        return metadataFrom(metadata, key)
      }
      catch (error) {
        if (statusOf(error) === 404) return null
        throw error
      }
    },
    async read(key, range) {
      const file: File = bucket.file(key)
      return file.createReadStream(range)
    },
    async createUploadSession({ key, origin }) {
      // Uniform bucket-level access rejects predefinedAcl (e.g. private: true) with HTTP 400.
      const [uri] = await bucket.file(key).createResumableUpload({
        origin,
        metadata: { contentType: 'application/octet-stream' },
      })
      if (config.storage.mode === 'emulator') return browserUploadUrl(uri, config.storage.publicEndpoint)
      return uri
    },
    async write(key, body) {
      await bucket.file(key).save(body, {
        resumable: false,
        contentType: 'application/octet-stream',
      })
    },
    async copy(from, to) {
      await bucket.file(from).copy(bucket.file(to))
    },
    async delete(key) {
      try {
        await bucket.file(key).delete()
      }
      catch (error) {
        if (statusOf(error) === 404) return
        throw error
      }
    },
    async deletePrefix(prefix) {
      if (!prefix.includes('/')) {
        throw new Error('Refusing to delete a prefix that is not inside a user directory.')
      }
      await bucket.deleteFiles({ prefix, force: true })
    },
    async emptyBucket() {
      if (config.storage.mode !== 'emulator') {
        throw new Error('Refusing to empty a non-emulator bucket.')
      }
      await bucket.deleteFiles({ force: true })
    },
  }
}
