import { relations } from 'drizzle-orm'
import { boolean, index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
}

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  username: text('username').notNull().unique(),
  ...timestamps,
})

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  token: text('token').notNull().unique(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  ...timestamps,
}, table => [
  index('session_user_id_idx').on(table.userId),
])

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true, mode: 'date' }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true, mode: 'date' }),
  scope: text('scope'),
  password: text('password'),
  ...timestamps,
}, table => [
  index('account_user_id_idx').on(table.userId),
])

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  ...timestamps,
})

export const fileVisibility = pgEnum('file_visibility', ['private', 'public', 'shared'])

export const fileAccessRules = pgTable('file_access_rule', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  path: text('path').notNull(),
  visibility: fileVisibility('visibility').notNull(),
  ...timestamps,
}, table => [
  uniqueIndex('file_access_rule_owner_path_idx').on(table.ownerId, table.path),
])

export const fileAccessRuleUsers = pgTable('file_access_rule_user', {
  ruleId: uuid('rule_id').notNull().references(() => fileAccessRules.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
}, table => [
  primaryKey({ columns: [table.ruleId, table.userId] }),
])

export const storagePrincipals = pgTable('storage_principal', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  externalIdentity: text('external_identity').notNull(),
  status: text('status').notNull(),
  metadata: jsonb('metadata').$type<Record<string, string>>().notNull().default({}),
  ...timestamps,
})

export const storageCredentials = pgTable('storage_credential', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  provider: text('provider').notNull(),
  externalId: text('external_id').notNull(),
  metadata: jsonb('metadata').$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
}, table => [
  uniqueIndex('storage_credential_provider_external_idx').on(table.provider, table.externalId),
  index('storage_credential_user_id_idx').on(table.userId),
])

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  rules: many(fileAccessRules),
  credentials: many(storageCredentials),
}))

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}))

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}))

export const fileAccessRuleRelations = relations(fileAccessRules, ({ one, many }) => ({
  owner: one(user, { fields: [fileAccessRules.ownerId], references: [user.id] }),
  readers: many(fileAccessRuleUsers),
}))

export const fileAccessRuleUserRelations = relations(fileAccessRuleUsers, ({ one }) => ({
  rule: one(fileAccessRules, { fields: [fileAccessRuleUsers.ruleId], references: [fileAccessRules.id] }),
  user: one(user, { fields: [fileAccessRuleUsers.userId], references: [user.id] }),
}))

export const storageCredentialRelations = relations(storageCredentials, ({ one }) => ({
  user: one(user, { fields: [storageCredentials.userId], references: [user.id] }),
}))

export const schema = {
  user,
  session,
  account,
  verification,
  fileVisibility,
  fileAccessRules,
  fileAccessRuleUsers,
  storagePrincipals,
  storageCredentials,
  userRelations,
  sessionRelations,
  accountRelations,
  fileAccessRuleRelations,
  fileAccessRuleUserRelations,
  storageCredentialRelations,
}
