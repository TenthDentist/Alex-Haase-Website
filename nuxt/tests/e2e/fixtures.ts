import './env'
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { closeDb, getDb, type Database } from '../../server/db/client'
import { user } from '../../server/db/schema'
import { createObjectStorage, type ObjectStorage } from '../../server/infrastructure/storage/gcs'

export const baseURL = 'http://127.0.0.1:3001'

export interface TestAccount {
  name: string
  email: string
  username: string
  password: string
  id: string
}

let sequence = 0

export function accountDraft(label = 'user'): Omit<TestAccount, 'id'> {
  sequence += 1
  const username = `${label}${sequence.toString(36)}${randomBytes(3).toString('hex')}`.slice(0, 30)
  return {
    name: 'Test User',
    email: `${username}@example.com`,
    username,
    password: 'test-password-123',
  }
}

export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const root = document.querySelector('#__nuxt')
    return root !== null && '__vue_app__' in root
  })
}

export async function registerAccount(request: APIRequestContext, draft = accountDraft()): Promise<TestAccount> {
  const response = await request.post('/api/auth/sign-up/email', {
    data: draft,
  })
  expect(response.ok(), await response.text()).toBeTruthy()
  const body = await response.json() as { user?: { id?: string } }
  const id = body.user?.id
  expect(id).toBeTruthy()
  return { ...draft, id: id ?? '' }
}

export async function loginAccount(page: Page, account: Pick<TestAccount, 'email' | 'password'>): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page).toHaveURL(/\/files/)
}

interface WorkerFixtures {
  db: Database
  storage: ObjectStorage
}

export const test = base.extend<{}, WorkerFixtures>({
  db: [async ({}, use) => {
    const db = await getDb()
    await use(db)
    await closeDb()
  }, { scope: 'worker' }],
  storage: [async ({}, use) => {
    await use(createObjectStorage())
  }, { scope: 'worker' }],
})

export async function userIdByUsername(db: Database, username: string): Promise<string> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.username, username)).limit(1)
  if (!row) throw new Error(`Missing user ${username}`)
  return row.id
}

export { expect }
