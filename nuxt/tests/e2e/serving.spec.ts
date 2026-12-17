import type { APIRequestContext } from '@playwright/test'
import { expect, loginAccount, registerAccount, test, waitForHydration } from './fixtures'
import { appOrigin } from './env'
import { htmlFile, tinyPng, wavBytes } from './media'

const browserOptions = {
  baseURL: appOrigin,
  extraHTTPHeaders: { origin: appOrigin },
}

async function publish(request: APIRequestContext, body: { path: string, visibility: string, readers: string[] }) {
  const response = await request.post('/api/access-rules', { data: body })
  expect(response.ok(), await response.text()).toBeTruthy()
  return await response.json() as { id: string }
}

test('serves inline media, forces downloads, and honors ranges', async ({ page, request }) => {
  const owner = await registerAccount(page.request)
  const audio = wavBytes()
  await page.goto('/files')
  await waitForHydration(page)
  await page.getByLabel('Upload files').setInputFiles([
    { name: 'preview.wav', mimeType: 'application/octet-stream', buffer: audio },
    { name: 'pixel.png', mimeType: 'text/html', buffer: tinyPng },
    { name: 'page.html', mimeType: 'text/html', buffer: htmlFile },
    { name: 'script.js', mimeType: 'text/html', buffer: Buffer.from('alert(1)') },
  ])
  await expect(page.getByRole('listitem').filter({ hasText: 'preview.wav' })).toContainText('uploaded')
  await expect(page.getByRole('listitem').filter({ hasText: 'pixel.png' })).toContainText('uploaded')
  await expect(page.getByRole('listitem').filter({ hasText: 'page.html' })).toContainText('uploaded')
  await expect(page.getByRole('listitem').filter({ hasText: 'script.js' })).toContainText('uploaded')

  await page.request.post('/api/access-rules', { data: { path: '', visibility: 'public', readers: [] } })

  const wav = await request.get(`/u/${owner.username}/preview.wav`)
  expect(wav.status()).toBe(200)
  expect(wav.headers()['content-type']).toBe('audio/wav')
  expect(wav.headers()['content-disposition']).toContain('inline')
  expect(wav.headers()['cache-control']).toContain('no-store')
  expect(wav.headers()['x-content-type-options']).toBe('nosniff')
  expect(wav.headers()['content-security-policy']).toContain("default-src 'none'")
  expect(wav.headers()['accept-ranges']).toBe('bytes')
  expect(await wav.body()).toEqual(audio)

  const partial = await request.get(`/u/${owner.username}/preview.wav`, { headers: { range: 'bytes=0-9' } })
  expect(partial.status()).toBe(206)
  expect(partial.headers()['content-range']).toBe(`bytes 0-9/${audio.length}`)
  expect(partial.headers()['cache-control']).toContain('no-store')
  expect(await partial.body()).toEqual(audio.subarray(0, 10))

  const suffix = await request.get(`/u/${owner.username}/preview.wav`, { headers: { range: 'bytes=-4' } })
  expect(suffix.status()).toBe(206)
  expect(await suffix.body()).toEqual(audio.subarray(audio.length - 4))

  const beyond = await request.get(`/u/${owner.username}/preview.wav`, { headers: { range: `bytes=${audio.length}-` } })
  expect(beyond.status()).toBe(416)
  expect(beyond.headers()['content-range']).toBe(`bytes */${audio.length}`)
  expect(beyond.headers()['cache-control']).toContain('no-store')

  const multi = await request.get(`/u/${owner.username}/preview.wav`, { headers: { range: 'bytes=0-1,2-3' } })
  expect(multi.status()).toBe(416)

  const head = await request.fetch(`/u/${owner.username}/preview.wav`, { method: 'HEAD' })
  expect(head.status()).toBe(200)
  expect(head.headers()['content-type']).toBe('audio/wav')
  expect(await head.body()).toEqual(Buffer.alloc(0))

  const png = await request.get(`/u/${owner.username}/pixel.png`)
  expect(png.headers()['content-type']).toBe('image/png')
  expect(png.headers()['content-disposition']).toContain('inline')

  for (const name of ['page.html', 'script.js']) {
    const download = await request.get(`/u/${owner.username}/${name}`)
    expect(download.headers()['content-type']).toBe('application/octet-stream')
    expect(download.headers()['content-disposition']).toContain('attachment')
  }

  const playback = await page.evaluate(async (url) => {
    const element = document.createElement('audio')
    element.preload = 'auto'
    element.src = url
    document.body.append(element)
    await new Promise<void>((resolve, reject) => {
      element.onloadedmetadata = () => resolve()
      element.onerror = () => reject(new Error('The browser could not read the audio.'))
    })
    element.currentTime = Math.min(0.25, element.duration / 2)
    await new Promise<void>((resolve) => {
      element.onseeked = () => resolve()
    })
    return { duration: element.duration, currentTime: element.currentTime }
  }, `/u/${owner.username}/preview.wav`)
  expect(playback.duration).toBeGreaterThan(0.5)
  expect(playback.currentTime).toBeGreaterThan(0)

  await page.request.delete('/api/access-rules/' + (await (await page.request.get('/api/access-rules')).json() as { rules: Array<{ id: string }> }).rules[0]?.id)
  const denied = await request.get(`/u/${owner.username}/preview.wav`, { headers: { range: 'bytes=0-9' } })
  expect(denied.status()).toBe(404)
  expect(denied.headers()['cache-control']).toContain('no-store')
})

test('rejects encoded traversal and serves an owner file that is private', async ({ page, request }) => {
  const owner = await registerAccount(page.request)
  await page.goto('/files')
  await waitForHydration(page)
  await page.getByLabel('Upload files').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  })
  await expect(page.getByRole('link', { name: 'notes.txt' })).toBeVisible()
  expect((await request.get(`/u/${owner.username}/notes.txt`)).status()).toBe(404)
  expect((await page.request.get(`/u/${owner.username}/notes.txt`)).status()).toBe(200)
  expect((await request.get(`/u/${owner.username}/../secret.txt`)).status()).toBeGreaterThanOrEqual(400)
  expect((await request.get(`/u/${owner.username}/%2e%2e/secret.txt`)).status()).toBeGreaterThanOrEqual(400)
})

test('browses public folders, hides private entries, and redirects directory paths', async ({
  page,
  browser,
  request,
  storage,
}) => {
  const owner = await registerAccount(page.request)
  const files: Record<string, string> = {
    'tests/small.txt': 'small',
    'tests/sub/nested.txt': 'nested',
    'tests/secret.txt': 'secret',
    'tests/private-sub/hidden.txt': 'hidden',
    'private-dir/only-public.txt': 'public-only',
  }
  for (const [path, content] of Object.entries(files)) {
    await storage.write(`${owner.id}/${path}`, Buffer.from(content))
  }
  await storage.write(`${owner.id}/tests/sub/`, Buffer.alloc(0))
  await storage.write(`${owner.id}/tests/private-sub/`, Buffer.alloc(0))
  await storage.write(`${owner.id}/private-dir/`, Buffer.alloc(0))

  await publish(page.request, { path: 'tests/', visibility: 'public', readers: [] })
  await publish(page.request, { path: 'tests/secret.txt', visibility: 'private', readers: [] })
  await publish(page.request, { path: 'tests/private-sub/', visibility: 'private', readers: [] })
  await publish(page.request, { path: 'private-dir/only-public.txt', visibility: 'public', readers: [] })

  const redirect = await request.get(`/u/${owner.username}/tests`, { maxRedirects: 0 })
  expect(redirect.status()).toBe(302)
  expect(redirect.headers()['location']).toBe(`/u/${owner.username}/tests/`)
  expect(redirect.headers()['cache-control']).toContain('no-store')

  const anonContext = await browser.newContext(browserOptions)
  const anonPage = await anonContext.newPage()
  await anonPage.goto(`/u/${owner.username}/tests`)
  await expect(anonPage).toHaveURL(new RegExp(`/u/${owner.username}/tests/$`))
  await expect(anonPage.getByRole('link', { name: 'small.txt' })).toBeVisible()
  await expect(anonPage.getByRole('link', { name: 'sub/' })).toBeVisible()
  await expect(anonPage.getByRole('link', { name: 'secret.txt' })).toHaveCount(0)
  await expect(anonPage.getByRole('link', { name: 'private-sub/' })).toHaveCount(0)

  await anonPage.getByRole('link', { name: 'sub/' }).click()
  await expect(anonPage).toHaveURL(new RegExp(`/u/${owner.username}/tests/sub/$`))
  await expect(anonPage.getByRole('link', { name: 'nested.txt' })).toBeVisible()
  const subCrumb = anonPage.locator('nav[aria-label="Folder"]')
  await expect(subCrumb.locator('a', { hasText: owner.username })).toHaveCount(0)
  await expect(subCrumb.locator('a', { hasText: 'tests' })).toBeVisible()
  await anonContext.close()

  const file = await request.get(`/u/${owner.username}/tests/small.txt`)
  expect(file.status()).toBe(200)
  expect(await file.text()).toBe('small')

  const index = await request.get(`/u/${owner.username}/tests/`)
  expect(index.status()).toBe(200)
  expect(index.headers()['content-type']).toContain('text/html')
  expect(index.headers()['cache-control']).toContain('no-store')
  expect(index.headers()['x-content-type-options']).toBe('nosniff')
  expect(index.headers()['content-security-policy']).toContain('default-src \'none\'')
  const head = await request.fetch(`/u/${owner.username}/tests/`, { method: 'HEAD' })
  expect(head.status()).toBe(200)
  expect(await head.body()).toEqual(Buffer.alloc(0))

  expect((await request.get(`/u/${owner.username}/private-dir/`)).status()).toBe(404)
  expect((await request.get(`/u/${owner.username}/private-dir/only-public.txt`)).status()).toBe(200)
  expect((await request.get(`/u/${owner.username}/tests/private-sub/`)).status()).toBe(404)
  expect((await request.get(`/u/${owner.username}/tests/nonexistent/`)).status()).toBe(404)
  expect((await request.get(`/u/${owner.username}/`)).status()).toBe(404)

  await loginAccount(page, owner)
  const ownerRoot = await page.request.get(`/u/${owner.username}/`)
  expect(ownerRoot.status()).toBe(200)
  expect(await ownerRoot.text()).toContain('tests/')
  expect(await ownerRoot.text()).toContain('private-dir/')
})

test('shared folder browsing and file beats directory name', async ({ page, browser, request, storage }) => {
  const owner = await registerAccount(page.request)
  const readerContext = await browser.newContext(browserOptions)
  const reader = await registerAccount(readerContext.request)
  const strangerContext = await browser.newContext(browserOptions)
  await registerAccount(strangerContext.request)

  await storage.write(`${owner.id}/collab/notes.txt`, Buffer.from('notes'))
  await storage.write(`${owner.id}/collab/`, Buffer.alloc(0))
  await storage.write(`${owner.id}/readme`, Buffer.from('file-bytes'))
  await storage.write(`${owner.id}/readme/inside.txt`, Buffer.from('inside'))
  await storage.write(`${owner.id}/readme/`, Buffer.alloc(0))

  await publish(page.request, { path: 'readme', visibility: 'public', readers: [] })
  await publish(page.request, { path: 'readme/', visibility: 'public', readers: [] })
  const collabRule = await publish(page.request, {
    path: 'collab/',
    visibility: 'shared',
    readers: [reader.username],
  })

  expect((await request.get(`/u/${owner.username}/collab/`)).status()).toBe(404)
  expect((await request.get(`/u/${owner.username}/collab`)).status()).toBe(404)
  expect((await strangerContext.request.get(`/u/${owner.username}/collab/`)).status()).toBe(404)

  const readerIndex = await readerContext.request.get(`/u/${owner.username}/collab/`)
  expect(readerIndex.status()).toBe(200)
  expect(await readerIndex.text()).toContain('notes.txt')

  await page.request.delete(`/api/access-rules/${collabRule.id}`)
  expect((await readerContext.request.get(`/u/${owner.username}/collab/`)).status()).toBe(404)

  const readmeFile = await request.get(`/u/${owner.username}/readme`)
  expect(readmeFile.status()).toBe(200)
  expect(await readmeFile.body()).toEqual(Buffer.from('file-bytes'))

  const readmeDir = await request.get(`/u/${owner.username}/readme/`)
  expect(readmeDir.status()).toBe(200)
  expect(await readmeDir.text()).toContain('inside.txt')

  await readerContext.close()
  await strangerContext.close()
})

test('paginates directory indexes in test storage pages', async ({ page, storage }) => {
  const owner = await registerAccount(page.request)
  for (const name of ['a.txt', 'b.txt', 'c.txt']) {
    await storage.write(`${owner.id}/paginated/${name}`, Buffer.from(name))
  }
  await publish(page.request, { path: 'paginated/', visibility: 'public', readers: [] })

  await page.goto(`/u/${owner.username}/paginated/`)
  const namesOnFirst = await page.locator('table tbody tr td.name a').allTextContents()
  expect(namesOnFirst.length).toBe(2)

  await page.getByRole('link', { name: 'Next page' }).click()
  const namesOnSecond = await page.locator('table tbody tr td.name a').allTextContents()
  expect(namesOnSecond.length).toBe(1)

  const seen = new Set([...namesOnFirst, ...namesOnSecond].map(name => name.replace(/\/$/, '')))
  expect(seen).toEqual(new Set(['a.txt', 'b.txt', 'c.txt']))
})
