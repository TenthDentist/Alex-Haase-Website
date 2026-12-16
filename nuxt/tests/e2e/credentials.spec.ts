import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { expect, registerAccount, test } from './fixtures'
import { storageCredentials } from '../../server/db/schema'
import { appOrigin } from './env'

test('reports credential issuance as unavailable and does not revoke another user', async ({ page, browser, db }) => {
  const owner = await registerAccount(page.request)
  await page.goto('/credentials')
  await expect(page.getByText('Credential issuance is unavailable', { exact: true })).toBeVisible()
  await expect(page.getByText('fake-gcs-server 1.56.1')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Issue credential' })).toBeDisabled()
  await expect(page.getByLabel('Label')).toBeDisabled()

  const issued = await page.request.post('/api/credentials', { data: { label: 'Laptop' } })
  expect(issued.status()).toBe(501)

  const credentialId = randomUUID()
  await db.insert(storageCredentials).values({
    id: credentialId,
    userId: owner.id,
    label: 'Laptop',
    provider: 'gcs',
    externalId: `test-${credentialId}`,
    metadata: {},
    createdAt: new Date(),
  })

  const ownRevoke = await page.request.delete(`/api/credentials/${credentialId}`)
  expect(ownRevoke.status()).toBe(501)
  const [stillActive] = await db.select().from(storageCredentials).where(eq(storageCredentials.id, credentialId))
  expect(stillActive?.revokedAt).toBeNull()

  const otherContext = await browser.newContext({
    baseURL: appOrigin,
    extraHTTPHeaders: { origin: appOrigin },
  })
  await registerAccount(otherContext.request)
  const crossUser = await otherContext.request.delete(`/api/credentials/${credentialId}`)
  expect(crossUser.status()).toBe(404)
  const [unchanged] = await db.select().from(storageCredentials).where(and(
    eq(storageCredentials.id, credentialId),
    eq(storageCredentials.userId, owner.id),
  ))
  expect(unchanged?.revokedAt).toBeNull()
  const missing = await page.request.delete(`/api/credentials/${randomUUID()}`)
  expect(missing.status()).toBe(404)

  const listed = await page.request.get('/api/credentials')
  expect(listed.ok()).toBeTruthy()
  const body = await listed.json() as { available: boolean, credentials: Array<{ id: string }> }
  expect(body.available).toBe(false)
  expect(body.credentials.some(item => item.id === credentialId)).toBeTruthy()
  await otherContext.close()
})
