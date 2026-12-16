import { defineConfig, devices } from '@playwright/test'

process.env.DEPLOYMENT_ENV = 'test'
process.env.ALLOW_UNRESTRICTED_SIGNUP = 'true'
process.env.BETTER_AUTH_SECRET = 'local-development-secret-not-for-production-use'
process.env.BETTER_AUTH_URL = 'http://127.0.0.1:3001'
process.env.BETTER_AUTH_TRUSTED_ORIGINS = 'http://127.0.0.1:3001'
process.env.STORAGE_MODE = 'emulator'
process.env.STORAGE_API_ENDPOINT = 'http://127.0.0.1:4444'
process.env.STORAGE_PUBLIC_ENDPOINT = 'http://127.0.0.1:4444'
process.env.STORAGE_BUCKET = 'user-files'
process.env.GCP_PROJECT_ID = 'local-project'
process.env.GCS_LOCATION = 'us-central1'
process.env.DATABASE_URL = 'postgresql://alexhaase:alexhaase@127.0.0.1:5433/alexhaase_test'
process.env.DB_CONNECTION_MODE = 'tcp'
process.env.APP_RUNTIME = 'production'
delete process.env.GOOGLE_APPLICATION_CREDENTIALS
delete process.env.STORAGE_EMULATOR_HOST

const baseURL = 'http://127.0.0.1:3001'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 2,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    extraHTTPHeaders: {
      origin: baseURL,
    },
  },
  projects: [
    {
      name: 'setup',
      testMatch: /global\.setup\.ts/,
    },
    {
      name: 'chromium',
      testMatch: /.*\.spec\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
