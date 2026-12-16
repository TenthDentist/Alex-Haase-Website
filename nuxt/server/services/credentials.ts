import { and, eq, isNull, sql } from 'drizzle-orm'
import { createError } from 'h3'
import { MAX_ACTIVE_CREDENTIALS } from '../../shared/uploads'
import { renderRcloneConfig } from '../../shared/rclone'
import type { SessionUser } from '../auth/session'
import { getDb } from '../db/client'
import { storageCredentials, storagePrincipals } from '../db/schema'
import { loadConfig } from '../infrastructure/config'
import { isCredentialsUnavailable } from '../infrastructure/credentials/emulator'
import { getCredentialProvider } from '../infrastructure/credentials'

export interface CredentialView {
  id: string
  label: string
  createdAt: string
  revokedAt: string | null
}

export interface IssuedCredentialView extends CredentialView {
  rcloneConfig: string
}

function validateLabel(label: string): string {
  const trimmed = label.trim()
  if (trimmed.length < 1 || trimmed.length > 80) {
    throw createError({ statusCode: 400, statusMessage: 'Label must be 1–80 characters.' })
  }
  if ([...trimmed].some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code <= 0x1f || code === 0x7f
  })) {
    throw createError({ statusCode: 400, statusMessage: 'Label contains a control character.' })
  }
  return trimmed
}

function unavailable(error: unknown): never {
  if (isCredentialsUnavailable(error)) {
    throw createError({ statusCode: 501, statusMessage: error.message })
  }
  throw error
}

export function credentialAvailability(): { available: boolean, reason: string } {
  const provider = getCredentialProvider()
  return { available: provider.available, reason: provider.reason }
}

export async function listCredentials(user: SessionUser): Promise<CredentialView[]> {
  const db = await getDb()
  const rows = await db.select().from(storageCredentials).where(eq(storageCredentials.userId, user.id))
  return rows
    .map(row => ({
      id: row.id,
      label: row.label,
      createdAt: row.createdAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
    }))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
}

export async function issueCredential(user: SessionUser, labelInput: string): Promise<IssuedCredentialView> {
  const label = validateLabel(labelInput)
  const provider = getCredentialProvider()
  if (!provider.available) {
    throw createError({ statusCode: 501, statusMessage: provider.reason })
  }
  const db = await getDb()
  const [countRow] = await db.select({
    count: sql<number>`count(*)::int`,
  }).from(storageCredentials).where(and(
    eq(storageCredentials.userId, user.id),
    isNull(storageCredentials.revokedAt),
  ))
  if ((countRow?.count ?? 0) >= MAX_ACTIVE_CREDENTIALS) {
    throw createError({ statusCode: 409, statusMessage: 'Revoke a credential before creating another one.' })
  }

  let principal
  try {
    principal = await provider.ensureUserStorage(user.id)
  }
  catch (error) {
    unavailable(error)
  }
  const now = new Date()
  await db.insert(storagePrincipals).values({
    userId: user.id,
    provider: 'gcs',
    externalIdentity: principal.externalIdentity,
    status: 'ready',
    metadata: principal.metadata,
    createdAt: now,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: storagePrincipals.userId,
    set: {
      externalIdentity: principal.externalIdentity,
      status: 'ready',
      metadata: principal.metadata,
      updatedAt: now,
    },
  })

  let issued
  try {
    issued = await provider.issue(user.id, principal)
  }
  catch (error) {
    unavailable(error)
  }

  const config = loadConfig()
  if (config.storage.mode !== 'gcp') {
    await provider.revoke(issued.externalId).catch(() => undefined)
    throw createError({ statusCode: 500, statusMessage: 'Credential issuance is only available for Cloud Storage.' })
  }
  const rcloneConfig = renderRcloneConfig({
    accessKeyId: issued.accessKeyId,
    secretAccessKey: issued.secret,
    bucket: config.storage.bucket,
    userPrefix: user.id,
    region: config.storage.location,
  })

  try {
    const [row] = await db.insert(storageCredentials).values({
      userId: user.id,
      label,
      provider: 'gcs',
      externalId: issued.externalId,
      metadata: issued.metadata,
      createdAt: now,
    }).returning()
    if (!row) throw new Error('Credential row was not created.')
    return {
      id: row.id,
      label: row.label,
      createdAt: row.createdAt.toISOString(),
      revokedAt: null,
      rcloneConfig,
    }
  }
  catch (error) {
    await provider.revoke(issued.externalId)
    throw error
  }
}

export async function revokeCredential(user: SessionUser, id: string): Promise<void> {
  const db = await getDb()
  const [row] = await db.select().from(storageCredentials).where(and(
    eq(storageCredentials.id, id),
    eq(storageCredentials.userId, user.id),
  )).limit(1)
  if (!row || row.revokedAt) {
    throw createError({ statusCode: 404, statusMessage: 'Credential not found.' })
  }
  const provider = getCredentialProvider()
  try {
    await provider.revoke(row.externalId)
  }
  catch (error) {
    unavailable(error)
  }
  await db.update(storageCredentials).set({
    revokedAt: new Date(),
  }).where(eq(storageCredentials.id, row.id))
}
