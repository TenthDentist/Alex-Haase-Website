import { and, eq, inArray } from 'drizzle-orm'
import { createError } from 'h3'
import type { Visibility } from '../../shared/access'
import { VISIBILITIES } from '../../shared/access'
import { PathValidationError, validateRulePath } from '../../shared/paths'
import { normalizeUsername } from '../../shared/accounts'
import type { SessionUser } from '../auth/session'
import { getDb, isUniqueViolation } from '../db/client'
import { fileAccessRuleUsers, fileAccessRules, user } from '../db/schema'

export interface AccessRuleView {
  id: string
  path: string
  visibility: Visibility
  readers: string[]
  updatedAt: string
}

function badPath(error: unknown): never {
  if (error instanceof PathValidationError) {
    throw createError({ statusCode: 400, statusMessage: error.message })
  }
  throw error
}

async function readerIdsFor(owner: SessionUser, usernames: string[], visibility: Visibility): Promise<string[]> {
  if (visibility !== 'shared') return []
  const normalized = [...new Set(usernames.map(normalizeUsername))]
  if (normalized.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'A shared rule needs at least one reader.' })
  }
  if (normalized.includes(owner.username)) {
    throw createError({ statusCode: 400, statusMessage: 'You already have access to your own files.' })
  }
  const db = await getDb()
  const rows = await db.select({ id: user.id, username: user.username }).from(user).where(inArray(user.username, normalized))
  if (rows.length !== normalized.length) {
    throw createError({ statusCode: 400, statusMessage: 'One or more readers do not exist.' })
  }
  return rows.map(row => row.id)
}

async function withReaders(ruleIds: string[]): Promise<Map<string, string[]>> {
  const readers = new Map<string, string[]>()
  if (ruleIds.length === 0) return readers
  const db = await getDb()
  const rows = await db.select({
    ruleId: fileAccessRuleUsers.ruleId,
    username: user.username,
  }).from(fileAccessRuleUsers)
    .innerJoin(user, eq(user.id, fileAccessRuleUsers.userId))
    .where(inArray(fileAccessRuleUsers.ruleId, ruleIds))
  for (const row of rows) {
    const current = readers.get(row.ruleId) ?? []
    current.push(row.username)
    readers.set(row.ruleId, current)
  }
  return readers
}

export async function listAccessRules(owner: SessionUser): Promise<AccessRuleView[]> {
  const db = await getDb()
  const rules = await db.select().from(fileAccessRules).where(eq(fileAccessRules.ownerId, owner.id))
  const readers = await withReaders(rules.map(rule => rule.id))
  return rules
    .map(rule => ({
      id: rule.id,
      path: rule.path,
      visibility: rule.visibility,
      readers: (readers.get(rule.id) ?? []).sort(),
      updatedAt: rule.updatedAt.toISOString(),
    }))
    .sort((left, right) => left.path.localeCompare(right.path))
}

export async function createAccessRule(
  owner: SessionUser,
  input: { path: string, visibility: Visibility, readers: string[] },
): Promise<AccessRuleView> {
  if (!VISIBILITIES.includes(input.visibility)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown visibility.' })
  }
  let path: string
  try {
    path = validateRulePath(input.path)
  }
  catch (error) {
    badPath(error)
  }
  const readerIds = await readerIdsFor(owner, input.readers, input.visibility)
  const now = new Date()
  const db = await getDb()
  try {
    return await db.transaction(async (tx) => {
      const [rule] = await tx.insert(fileAccessRules).values({
        ownerId: owner.id,
        path,
        visibility: input.visibility,
        createdAt: now,
        updatedAt: now,
      }).returning()
      if (!rule) throw createError({ statusCode: 500, statusMessage: 'The access rule was not created.' })
      if (readerIds.length > 0) {
        await tx.insert(fileAccessRuleUsers).values(readerIds.map(userId => ({ ruleId: rule.id, userId })))
      }
      const readers = input.visibility === 'shared'
        ? [...new Set(input.readers.map(normalizeUsername))].sort()
        : []
      return {
        id: rule.id,
        path: rule.path,
        visibility: rule.visibility,
        readers,
        updatedAt: rule.updatedAt.toISOString(),
      }
    })
  }
  catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, statusMessage: 'An access rule already exists for that path.' })
    }
    throw error
  }
}

export async function updateAccessRule(
  owner: SessionUser,
  id: string,
  input: { visibility: Visibility, readers: string[] },
): Promise<AccessRuleView> {
  if (!VISIBILITIES.includes(input.visibility)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown visibility.' })
  }
  const readerIds = await readerIdsFor(owner, input.readers, input.visibility)
  const db = await getDb()
  return await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(fileAccessRules).where(and(
      eq(fileAccessRules.id, id),
      eq(fileAccessRules.ownerId, owner.id),
    )).limit(1)
    if (!existing) throw createError({ statusCode: 404, statusMessage: 'Access rule not found.' })
    const now = new Date()
    const [rule] = await tx.update(fileAccessRules).set({
      visibility: input.visibility,
      updatedAt: now,
    }).where(eq(fileAccessRules.id, existing.id)).returning()
    if (!rule) throw createError({ statusCode: 500, statusMessage: 'The access rule was not updated.' })
    await tx.delete(fileAccessRuleUsers).where(eq(fileAccessRuleUsers.ruleId, rule.id))
    if (readerIds.length > 0) {
      await tx.insert(fileAccessRuleUsers).values(readerIds.map(userId => ({ ruleId: rule.id, userId })))
    }
    return {
      id: rule.id,
      path: rule.path,
      visibility: rule.visibility,
      readers: input.visibility === 'shared' ? [...new Set(input.readers.map(normalizeUsername))].sort() : [],
      updatedAt: rule.updatedAt.toISOString(),
    }
  })
}

export async function deleteAccessRule(owner: SessionUser, id: string): Promise<void> {
  const db = await getDb()
  const deleted = await db.delete(fileAccessRules).where(and(
    eq(fileAccessRules.id, id),
    eq(fileAccessRules.ownerId, owner.id),
  )).returning({ id: fileAccessRules.id })
  if (deleted.length === 0) throw createError({ statusCode: 404, statusMessage: 'Access rule not found.' })
}

export async function rulesForOwner(ownerId: string): Promise<Array<{ path: string, visibility: Visibility, readerIds: string[] }>> {
  const db = await getDb()
  const rules = await db.select().from(fileAccessRules).where(eq(fileAccessRules.ownerId, ownerId))
  const ids = rules.map(rule => rule.id)
  const memberships = ids.length === 0
    ? []
    : await db.select().from(fileAccessRuleUsers).where(inArray(fileAccessRuleUsers.ruleId, ids))
  return rules.map(rule => ({
    path: rule.path,
    visibility: rule.visibility,
    readerIds: memberships.filter(member => member.ruleId === rule.id).map(member => member.userId),
  }))
}
