import type { APIRequestContext } from '@playwright/test'
import { eq } from 'drizzle-orm'
import { expect, registerAccount, test } from './fixtures'
import { fileAccessRuleUsers, fileAccessRules } from '../../server/db/schema'
import { readObject } from './media'
import { appOrigin } from './env'

const browserOptions = {
  baseURL: appOrigin,
  extraHTTPHeaders: { origin: appOrigin },
}

async function publish(request: APIRequestContext, body: { path: string, visibility: string, readers: string[] }) {
  const response = await request.post('/api/access-rules', { data: body })
  expect(response.ok(), await response.text()).toBeTruthy()
  return await response.json() as { id: string }
}

async function status(request: APIRequestContext, username: string, path: string): Promise<number> {
  return (await request.get(`/u/${username}/${path}`)).status()
}

test('applies private, public, shared, and longest-match rules', async ({ page, browser, request, storage, db }) => {
  const owner = await registerAccount(page.request)
  const readerContext = await browser.newContext(browserOptions)
  const reader = await registerAccount(readerContext.request)
  const strangerContext = await browser.newContext(browserOptions)
  const stranger = await registerAccount(strangerContext.request)
  const files = [
    'music/song.mp3',
    'music/unreleased/master.wav',
    'music/unreleased/preview.mp3',
    'music-backup/song.mp3',
    'music/collaboration/notes.txt',
    'music/collaboration/secret.mp3',
    'private.txt',
  ]
  for (const path of files) await storage.write(`${owner.id}/${path}`, Buffer.from(path))

  await page.goto('/access')
  await page.getByLabel('Path').fill('music/')
  await page.getByLabel('Visibility').selectOption('public')
  await page.getByRole('button', { name: 'Add rule' }).click()
  await expect(page.getByRole('cell', { name: 'music/', exact: true })).toBeVisible()

  await publish(page.request, { path: 'music/unreleased/', visibility: 'private', readers: [reader.username] })
  await publish(page.request, { path: 'music/unreleased/preview.mp3', visibility: 'public', readers: [] })
  const collaboration = await publish(page.request, { path: 'music/collaboration/', visibility: 'shared', readers: [reader.username] })
  const secret = await publish(page.request, { path: 'music/collaboration/secret.mp3', visibility: 'shared', readers: [stranger.username] })

  expect(await status(request, owner.username, 'music/song.mp3')).toBe(200)
  expect(await status(request, owner.username, 'music/unreleased/master.wav')).toBe(404)
  expect(await status(page.request, owner.username, 'music/unreleased/master.wav')).toBe(200)
  expect(await status(request, owner.username, 'music/unreleased/preview.mp3')).toBe(200)
  expect(await status(request, owner.username, 'music-backup/song.mp3')).toBe(404)
  expect(await status(request, owner.username, 'private.txt')).toBe(404)
  expect(await status(readerContext.request, owner.username, 'music/collaboration/notes.txt')).toBe(200)
  expect(await status(request, owner.username, 'music/collaboration/notes.txt')).toBe(404)
  expect(await status(readerContext.request, owner.username, 'music/collaboration/secret.mp3')).toBe(404)
  expect(await status(strangerContext.request, owner.username, 'music/collaboration/secret.mp3')).toBe(200)
  expect(await status(strangerContext.request, owner.username, 'music/collaboration/notes.txt')).toBe(404)

  const writeAttempt = await readerContext.request.post('/api/files/upload-sessions', {
    data: { files: [{ path: 'music/collaboration/notes.txt', size: 4 }] },
  })
  expect(writeAttempt.ok()).toBeTruthy()
  expect(await readObject(storage, `${owner.id}/music/collaboration/notes.txt`)).toEqual(Buffer.from('music/collaboration/notes.txt'))
  expect((await readerContext.request.patch(`/api/access-rules/${collaboration.id}`, {
    data: { visibility: 'public', readers: [] },
  })).status()).toBe(404)

  expect((await page.request.patch(`/api/access-rules/${collaboration.id}`, {
    data: { visibility: 'shared', readers: [stranger.username] },
  })).ok()).toBeTruthy()
  expect(await status(readerContext.request, owner.username, 'music/collaboration/notes.txt')).toBe(404)
  expect(await status(strangerContext.request, owner.username, 'music/collaboration/notes.txt')).toBe(200)

  expect((await page.request.delete(`/api/access-rules/${secret.id}`)).ok()).toBeTruthy()
  expect(await status(strangerContext.request, owner.username, 'music/collaboration/secret.mp3')).toBe(200)
  expect(await status(readerContext.request, owner.username, 'music/collaboration/secret.mp3')).toBe(404)

  expect((await page.request.post('/api/access-rules', {
    data: { path: 'music/', visibility: 'private', readers: [] },
  })).status()).toBe(409)

  const publicWithReaders = await publish(page.request, {
    path: 'private.txt',
    visibility: 'public',
    readers: [reader.username],
  })
  const memberships = await db.select().from(fileAccessRuleUsers).where(eq(fileAccessRuleUsers.ruleId, publicWithReaders.id))
  expect(memberships).toEqual([])
  const [stored] = await db.select().from(fileAccessRules).where(eq(fileAccessRules.id, publicWithReaders.id))
  expect(stored?.visibility).toBe('public')

  await readerContext.close()
  await strangerContext.close()
})

test('a root rule is replaced by a more specific file rule', async ({ page, request, storage }) => {
  const owner = await registerAccount(page.request)
  await storage.write(`${owner.id}/open.txt`, Buffer.from('open'))
  await storage.write(`${owner.id}/closed.txt`, Buffer.from('closed'))
  await publish(page.request, { path: '', visibility: 'public', readers: [] })
  await publish(page.request, { path: 'closed.txt', visibility: 'private', readers: [] })
  expect(await status(request, owner.username, 'open.txt')).toBe(200)
  expect(await status(request, owner.username, 'closed.txt')).toBe(404)
  expect(await status(page.request, owner.username, 'closed.txt')).toBe(200)
})
