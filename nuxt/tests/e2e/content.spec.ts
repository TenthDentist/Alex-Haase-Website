import { expect, test } from './fixtures'

test('renders repository markdown and reports the production runtime', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Alex Haase' })).toBeVisible()
  await expect(page.getByText('placeholder copy')).toBeVisible()
  await page.goto('/about')
  await expect(page.getByRole('heading', { name: 'About' })).toBeVisible()
  await expect(page.getByText('rendered by Nuxt Content')).toBeVisible()

  const health = await request.get('/api/health')
  expect(health.status()).toBe(200)
  await expect(health.json()).resolves.toMatchObject({
    ok: true,
    database: true,
    storage: true,
    runtime: 'production',
  })
})
