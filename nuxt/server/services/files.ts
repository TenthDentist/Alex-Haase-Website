import { eq } from 'drizzle-orm'
import { createError } from 'h3'
import { PathValidationError, directoryKey, isAddressablePath, objectKey, validateDirectoryPath, validateFilePath } from '../../shared/paths'
import type { SessionUser } from '../auth/session'
import { getDb } from '../db/client'
import { user } from '../db/schema'
import { createObjectStorage, type ObjectStorage } from '../infrastructure/storage/gcs'
import { loadConfig } from '../infrastructure/config'

export interface FileEntry {
  kind: 'file' | 'directory'
  path: string
  name: string
  size: number | null
  updatedAt: string | null
  addressable: boolean
}

export interface FileListing {
  prefix: string
  entries: FileEntry[]
  nextPageToken: string | null
}

let storageSingleton: ObjectStorage | null = null

export function getObjectStorage(): ObjectStorage {
  storageSingleton ??= createObjectStorage(loadConfig())
  return storageSingleton
}

function badPath(error: unknown): never {
  if (error instanceof PathValidationError) {
    throw createError({ statusCode: 400, statusMessage: error.message })
  }
  throw error
}

function relativeName(userId: string, key: string): string {
  const prefix = `${userId}/`
  if (!key.startsWith(prefix)) {
    throw createError({ statusCode: 500, statusMessage: 'Storage returned an object outside the user prefix.' })
  }
  return key.slice(prefix.length)
}

function entryName(path: string): string {
  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path
  return trimmed.split('/').pop() ?? trimmed
}

export async function listFiles(user: SessionUser, prefixInput: string, pageToken?: string): Promise<FileListing> {
  let prefix: string
  try {
    prefix = validateDirectoryPath(prefixInput)
  }
  catch (error) {
    badPath(error)
  }
  const page = await getObjectStorage().list(directoryKey(user.id, prefix), pageToken)
  const directories = page.prefixes.map((key) => {
    const path = relativeName(user.id, key)
    return {
      kind: 'directory' as const,
      path,
      name: entryName(path),
      size: null,
      updatedAt: null,
      addressable: isAddressablePath(path),
    }
  })
  const files = page.objects.map((object) => {
    const path = relativeName(user.id, object.key)
    return {
      kind: 'file' as const,
      path,
      name: entryName(path),
      size: object.size,
      updatedAt: object.updatedAt,
      addressable: isAddressablePath(path),
    }
  })
  const entries = [...directories, ...files].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1
    return left.name.localeCompare(right.name)
  })
  return { prefix, entries, nextPageToken: page.nextPageToken }
}

export async function createDirectory(user: SessionUser, pathInput: string): Promise<{ path: string }> {
  let path: string
  try {
    path = validateDirectoryPath(pathInput)
    if (path === '') throw new PathValidationError('Choose a folder name.')
  }
  catch (error) {
    badPath(error)
  }
  await getObjectStorage().write(directoryKey(user.id, path), Buffer.alloc(0))
  return { path }
}

export async function createUploadSessions(
  user: SessionUser,
  files: Array<{ path: string, size: number }>,
  origin: string,
): Promise<Array<{ path: string, uploadUrl: string }>> {
  const storage = getObjectStorage()
  const sessions = []
  for (const file of files) {
    let path: string
    try {
      path = validateFilePath(file.path)
    }
    catch (error) {
      badPath(error)
    }
    const uploadUrl = await storage.createUploadSession({
      key: objectKey(user.id, path),
      origin,
    })
    sessions.push({ path, uploadUrl })
  }
  return sessions
}

export async function deleteOwnedPath(user: SessionUser, pathInput: string): Promise<void> {
  const storage = getObjectStorage()
  if (pathInput.endsWith('/')) {
    let path: string
    try {
      path = validateDirectoryPath(pathInput)
      if (path === '') throw new PathValidationError('Refusing to delete the user root.')
    }
    catch (error) {
      badPath(error)
    }
    await storage.deletePrefix(directoryKey(user.id, path))
    return
  }
  let path: string
  try {
    path = validateFilePath(pathInput)
  }
  catch (error) {
    badPath(error)
  }
  const existing = await storage.stat(objectKey(user.id, path))
  if (!existing) throw createError({ statusCode: 404, statusMessage: 'File not found.' })
  await storage.delete(existing.key)
}

export async function moveOwnedFile(user: SessionUser, fromInput: string, toInput: string): Promise<{ path: string }> {
  let from: string
  let to: string
  try {
    from = validateFilePath(fromInput)
    to = validateFilePath(toInput)
  }
  catch (error) {
    badPath(error)
  }
  if (from === to) return { path: to }
  const storage = getObjectStorage()
  const source = await storage.stat(objectKey(user.id, from))
  if (!source) throw createError({ statusCode: 404, statusMessage: 'File not found.' })
  const destinationKey = objectKey(user.id, to)
  const destination = await storage.stat(destinationKey)
  if (destination) throw createError({ statusCode: 409, statusMessage: 'A file already exists at that path.' })
  await storage.copy(source.key, destinationKey)
  try {
    await storage.delete(source.key)
  }
  catch (error) {
    await storage.delete(destinationKey)
    throw error
  }
  return { path: to }
}

export async function ownerFromUsername(username: string): Promise<SessionUser | null> {
  const db = await getDb()
  const [row] = await db.select({
    id: user.id,
    email: user.email,
    name: user.name,
    username: user.username,
  }).from(user).where(eq(user.username, username)).limit(1)
  return row ?? null
}
