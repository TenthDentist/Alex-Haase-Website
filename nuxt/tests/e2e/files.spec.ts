import type { APIRequestContext } from '@playwright/test'
import { accountDraft, expect, registerAccount, test, waitForHydration } from './fixtures'
import { largeBytes, readObject } from './media'

test('uploads directly to storage, then moves and deletes', async ({ page, storage }) => {
  const puts: string[] = []
  const sessionBodies: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PUT') puts.push(request.url())
    if (request.url().includes('/api/files/upload-sessions')) sessionBodies.push(request.postData() ?? '')
  })
  const draft = accountDraft('files')
  await page.goto('/register')
  await page.getByLabel('Name', { exact: true }).fill(draft.name)
  await page.getByLabel('Email').fill(draft.email)
  await page.getByLabel('Username').fill(draft.username)
  await page.getByLabel('Password').fill(draft.password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('This folder is empty')).toBeVisible()

  await page.getByLabel('New folder').fill('music')
  await page.getByRole('button', { name: 'Create folder' }).click()
  await page.getByRole('link', { name: 'music/' }).click()
  await expect(page).toHaveURL(/prefix=music(%2F|\/)/)
  await expect(page.getByText('This folder is empty')).toBeVisible()

  const marker = 'direct-upload-marker'
  await page.getByLabel('Upload files').setInputFiles([
    { name: 'song.txt', mimeType: 'text/plain', buffer: Buffer.from(marker) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('second file') },
  ])
  await expect(page.getByRole('listitem').filter({ hasText: 'music/song.txt' })).toContainText('uploaded')
  await expect(page.getByRole('listitem').filter({ hasText: 'music/notes.txt' })).toContainText('uploaded')
  const song = page.locator('table').getByRole('link', { name: 'song.txt', exact: true })
  const next = page.getByRole('button', { name: 'Next page' })
  await expect(song.or(next)).toBeVisible()
  if (await song.count() === 0) await next.click()
  await expect(song).toBeVisible()
  expect(sessionBodies.some(body => body.includes(marker))).toBeFalsy()
  expect(sessionBodies.some(body => body.includes('"size"'))).toBeTruthy()
  expect(puts.some(url => url.startsWith('http://127.0.0.1:4444/'))).toBeTruthy()

  const account = await page.request.get('/api/auth/get-session')
  const body = await account.json() as { user?: { id?: string } }
  const userId = body.user?.id ?? ''
  expect(await readObject(storage, `${userId}/music/song.txt`)).toEqual(Buffer.from(marker))

  const link = page.getByRole('link', { name: 'song.txt' })
  const href = await link.getAttribute('href')
  const response = await page.request.get(href ?? '')
  expect(response.status()).toBe(200)
  expect(await response.body()).toEqual(Buffer.from(marker))

  await page.getByRole('button', { name: 'Rename' }).first().click()
  await page.getByLabel(/New path/).fill('music/renamed.txt')
  await page.getByRole('button', { name: 'Move' }).click()
  const renamed = page.locator('table').getByRole('link', { name: 'renamed.txt', exact: true })
  await expect(renamed.or(page.getByRole('button', { name: 'Next page' }))).toBeVisible()
  if (await renamed.count() === 0) await page.getByRole('button', { name: 'Next page' }).click()
  await expect(renamed).toBeVisible()

  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('row', { name: /renamed.txt/ }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('link', { name: 'renamed.txt' })).toHaveCount(0)
})

test('replaces a file, retries a failed transfer, and stores a chunked upload', async ({ page, storage }) => {
  const account = await registerAccount(page.request)
  await page.goto('/files')
  await waitForHydration(page)
  const payload = largeBytes()
  await page.getByLabel('Upload files').setInputFiles({
    name: 'album.bin',
    mimeType: 'application/octet-stream',
    buffer: payload,
  })
  await expect(page.getByRole('link', { name: 'album.bin' })).toBeVisible()
  expect(await readObject(storage, `${account.id}/album.bin`)).toEqual(payload)

  await page.route('http://127.0.0.1:4444/**', route => route.abort())
  await page.getByLabel('Upload files').setInputFiles({
    name: 'album.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('replacement'),
  })
  await expect(page.getByText('failed')).toBeVisible()
  await page.unroute('http://127.0.0.1:4444/**')
  await page.getByLabel('Upload files').setInputFiles({
    name: 'album.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('replacement'),
  })
  await expect(page.getByText('uploaded').last()).toBeVisible()
  expect(await readObject(storage, `${account.id}/album.bin`)).toEqual(Buffer.from('replacement'))
})

test('rejects invalid paths, missing files, and cross-user writes', async ({ page, browser, storage }) => {
  const owner = await registerAccount(page.request)
  await storage.write(`${owner.id}/keep.txt`, Buffer.from('owner'))
  const otherContext = await browser.newContext({
    baseURL: 'http://127.0.0.1:3001',
    extraHTTPHeaders: { origin: 'http://127.0.0.1:3001' },
  })
  const other = await registerAccount(otherContext.request)
  await storage.write(`${other.id}/keep.txt`, Buffer.from('other'))

  const traversal = await page.request.post('/api/files/upload-sessions', {
    data: { files: [{ path: '../secret.txt', size: 1 }] },
  })
  expect(traversal.status()).toBe(400)
  const negative = await page.request.post('/api/files/upload-sessions', {
    data: { files: [{ path: 'large.bin', size: -1 }] },
  })
  expect(negative.status()).toBe(400)
  const huge = await page.request.post('/api/files/upload-sessions', {
    data: { files: [{ path: 'large.bin', size: 6 * 1024 * 1024 * 1024 }] },
  })
  const hugeText = await huge.text()
  expect(huge.ok(), hugeText).toBeTruthy()
  const hugeBody = JSON.parse(hugeText) as { files?: Array<{ uploadUrl?: string }> }
  expect(hugeBody.files?.[0]?.uploadUrl).toContain('http://127.0.0.1:4444/')
  const missing = await page.request.post('/api/files/delete', { data: { path: 'missing.txt' } })
  expect(missing.status()).toBe(404)
  const deleted = await otherContext.request.post('/api/files/delete', { data: { path: 'keep.txt' } })
  expect(deleted.ok()).toBeTruthy()
  expect(await storage.stat(`${owner.id}/keep.txt`)).not.toBeNull()
  expect(await storage.stat(`${other.id}/keep.txt`)).toBeNull()
  await otherContext.close()
})

test('pages a folder that does not fit on one test page', async ({ page, storage }) => {
  const account = await registerAccount(page.request)
  await storage.write(`${account.id}/one.txt`, Buffer.from('1'))
  await storage.write(`${account.id}/two.txt`, Buffer.from('2'))
  await storage.write(`${account.id}/three.txt`, Buffer.from('3'))
  await page.goto('/files')
  await waitForHydration(page)
  const table = page.locator('table')
  await expect(table).toBeVisible()
  const seen = new Set<string>()
  for (let attempt = 0; attempt < 4; attempt += 1) {
    for (const name of ['one.txt', 'two.txt', 'three.txt']) {
      if (await table.getByRole('link', { name, exact: true }).count()) seen.add(name)
    }
    const next = page.getByRole('button', { name: 'Next page' })
    if (await next.count() === 0) break
    const before = (await table.locator('tbody a').allTextContents()).map(text => text.trim())
    const nextResponse = page.waitForResponse(response => response.url().includes('/api/files') && response.request().method() === 'GET' && response.ok())
    await next.click()
    await nextResponse
    await expect(table.locator('tbody a')).not.toHaveText(before)
  }
  expect([...seen].sort()).toEqual(['one.txt', 'three.txt', 'two.txt'])
})

test('leaves the next file on the next page when a directory marker fills a slot', async ({ page, storage }) => {
  const account = await registerAccount(page.request)
  const created = await page.request.post('/api/files/directories', { data: { path: 'music/' } })
  expect(created.ok()).toBeTruthy()
  await storage.write(`${account.id}/music/notes.txt`, Buffer.from('notes'))
  await storage.write(`${account.id}/music/song.txt`, Buffer.from('song'))

  const listing = await collectPages(page.request, 'music/')
  expect(listing.entries[0]).toEqual(['notes.txt'])
  expect(listing.entries[1]).toEqual(['song.txt'])
  expect(listing.pages).toBe(2)

  await page.goto('/files?prefix=music/')
  await waitForHydration(page)
  const table = page.locator('table')
  await expect(table.getByRole('link', { name: 'notes.txt', exact: true })).toBeVisible()
  await expect(table.getByRole('link', { name: 'song.txt', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(table.getByRole('link', { name: 'song.txt', exact: true })).toBeVisible()
  await expect(table.getByRole('link', { name: 'notes.txt', exact: true })).toHaveCount(0)
})

test('reaches every folder and file by following storage page tokens', async ({ page, storage }) => {
  const account = await registerAccount(page.request)
  for (const path of ['alpha/', 'beta/', 'gamma/']) {
    const created = await page.request.post('/api/files/directories', { data: { path } })
    expect(created.ok()).toBeTruthy()
  }
  await storage.write(`${account.id}/music/kept.txt`, Buffer.from('kept'))
  for (const name of ['n.txt', 'o.txt', 'p.txt']) {
    await storage.write(`${account.id}/${name}`, Buffer.from(name))
  }

  const listing = await collectPages(page.request)
  expect(listing.pages).toBeGreaterThan(1)
  expect(listing.entries[0]).toContain('alpha/')
  expect(listing.entries[0]).not.toContain('p.txt')
  expect(listing.names.filter(name => name.endsWith('/')).sort()).toEqual(['alpha/', 'beta/', 'gamma/', 'music/'])
  expect(listing.names.filter(name => !name.endsWith('/')).sort()).toEqual(['n.txt', 'o.txt', 'p.txt'])

  await page.goto('/files')
  await waitForHydration(page)
  const seen = new Set<string>()
  const table = page.locator('table')
  for (let attempt = 0; attempt < 8; attempt += 1) {
    for (const name of ['alpha/', 'beta/', 'gamma/', 'music/', 'n.txt', 'o.txt', 'p.txt']) {
      if (await table.getByRole('link', { name, exact: true }).count()) seen.add(name)
    }
    const next = page.getByRole('button', { name: 'Next page' })
    if (await next.count() === 0) break
    const before = (await table.locator('tbody a').allTextContents()).map(text => text.trim())
    const nextResponse = page.waitForResponse(response => response.url().includes('/api/files') && response.request().method() === 'GET' && response.ok())
    await next.click()
    await nextResponse
    await expect(table.locator('tbody a')).not.toHaveText(before)
  }
  expect([...seen].sort()).toEqual(['alpha/', 'beta/', 'gamma/', 'music/', 'n.txt', 'o.txt', 'p.txt'])
})

test('keeps the folder the user opened when an older listing returns later', async ({ page, storage }) => {
  const account = await registerAccount(page.request)
  await storage.write(`${account.id}/root.txt`, Buffer.from('root'))
  await storage.write(`${account.id}/music/inside.txt`, Buffer.from('inside'))

  let holdRoot = false
  let releaseRoot: (() => void) | undefined
  const rootGate = new Promise<void>((resolve) => {
    releaseRoot = resolve
  })
  let markRootStarted: (() => void) | undefined
  const rootStarted = new Promise<void>((resolve) => {
    markRootStarted = resolve
  })
  let heldRoots = 0

  await page.route('**/api/files**', async (route) => {
    const request = route.request()
    if (holdRoot && isRootListing(request.url(), request.method())) {
      heldRoots += 1
      markRootStarted?.()
      markRootStarted = undefined
      await rootGate
    }
    await route.continue()
  })

  await page.goto('/files?prefix=music/')
  await waitForHydration(page)
  await expect(page.getByRole('link', { name: 'inside.txt', exact: true })).toBeVisible()

  holdRoot = true
  await page.getByRole('navigation', { name: 'Folder' }).getByRole('link', { name: 'Files', exact: true }).click()
  await expect(page).toHaveURL(/\/files$/)
  await rootStarted

  const folderListed = page.waitForResponse((response) => {
    if (response.request().method() !== 'GET') return false
    const url = new URL(response.url())
    return url.pathname === '/api/files' && url.searchParams.get('prefix') === 'music/'
  })
  await page.goBack({ waitUntil: 'commit' })
  await folderListed
  await expect(page).toHaveURL(/prefix=music/)
  await expect(page.getByRole('link', { name: 'inside.txt', exact: true })).toBeVisible()

  const staleResponses = Promise.all(Array.from({ length: heldRoots }, () => page.waitForResponse((response) => {
    return isRootListing(response.url(), response.request().method())
  })))
  releaseRoot?.()
  await staleResponses
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)))
  }))

  await expect(page).toHaveURL(/prefix=music/)
  await expect(page.getByRole('link', { name: 'inside.txt', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'root.txt', exact: true })).toHaveCount(0)
})

interface ListedPage {
  entries: Array<{ kind: string, name: string, path: string }>
  nextPageToken: string | null
}

function isRootListing(url: string, method: string): boolean {
  if (method !== 'GET') return false
  const parsed = new URL(url)
  return parsed.pathname === '/api/files' && (parsed.searchParams.get('prefix') ?? '') === ''
}

async function collectPages(request: APIRequestContext, prefix = ''): Promise<{
  pages: number
  entries: string[][]
  names: string[]
}> {
  const names: string[] = []
  const entries: string[][] = []
  let token: string | null = null
  let pages = 0
  do {
    const params = new URLSearchParams()
    if (prefix) params.set('prefix', prefix)
    if (token) params.set('pageToken', token)
    const query = params.size > 0 ? `?${params.toString()}` : ''
    const response = await request.get(`/api/files${query}`)
    const text = await response.text()
    expect(response.ok(), text).toBeTruthy()
    const body = JSON.parse(text) as ListedPage
    const pageNames = body.entries.map(entry => entry.kind === 'directory' ? `${entry.name}/` : entry.name)
    entries.push(pageNames)
    names.push(...pageNames)
    token = body.nextPageToken
    pages += 1
  }
  while (token && pages < 8)
  return { pages, entries, names }
}
