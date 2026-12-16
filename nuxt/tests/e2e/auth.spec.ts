import { accountDraft, expect, loginAccount, registerAccount, test } from './fixtures'

test('registers, keeps a session, logs out, and logs in', async ({ page }) => {
  const draft = accountDraft('person')
  await page.goto('/register')
  await page.getByLabel('Name', { exact: true }).fill(draft.name)
  await page.getByLabel('Email').fill(draft.email)
  await page.getByLabel('Username').fill(draft.username)
  await page.getByLabel('Password').fill(draft.password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/files/)
  await expect(page.getByText('This folder is empty')).toBeVisible()
  await page.reload()
  await expect(page.getByText(draft.username)).toBeVisible()
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.goto('/files')
  await expect(page).toHaveURL(/\/login/)
  await loginAccount(page, draft)
  await expect(page.getByText('This folder is empty')).toBeVisible()
})

test('rejects wrong credentials, duplicates, invalid usernames, and anonymous API calls', async ({ page, request }) => {
  const account = await registerAccount(page.request)
  const wrong = await page.request.post('/api/auth/sign-in/email', {
    data: { email: account.email, password: 'wrong-password-123' },
  })
  expect(wrong.status()).toBe(401)

  const duplicateEmail = await request.post('/api/auth/sign-up/email', {
    data: { ...accountDraft('other'), email: account.email },
  })
  expect(duplicateEmail.ok()).toBeFalsy()

  const duplicateName = await request.post('/api/auth/sign-up/email', {
    data: { ...accountDraft('other'), username: account.username },
  })
  expect(duplicateName.ok()).toBeFalsy()

  const invalid = await request.post('/api/auth/sign-up/email', {
    data: { ...accountDraft('other'), username: 'bad_name' },
  })
  expect(invalid.ok()).toBeFalsy()

  const reserved = await request.post('/api/auth/sign-up/email', {
    data: { ...accountDraft('other'), username: 'files' },
  })
  expect(reserved.ok()).toBeFalsy()

  const anonymous = await request.get('/api/files')
  expect(anonymous.status()).toBe(401)
  const mutation = await request.post('/api/files/directories', { data: { path: 'music/' } })
  expect(mutation.status()).toBe(401)
})
