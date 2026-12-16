import { expect, registerAccount, test, waitForHydration } from './fixtures'
import { htmlFile, tinyPng, wavBytes } from './media'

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
