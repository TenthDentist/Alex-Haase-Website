import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig, resetConfigForTests } from '../../server/infrastructure/config'

const ORIGINAL = { ...process.env }

function baseEnv(): void {
  process.env.DEPLOYMENT_ENV = 'local'
  process.env.ALLOW_UNRESTRICTED_SIGNUP = 'false'
  process.env.BETTER_AUTH_SECRET = 'local-development-secret-not-for-production-use'
  process.env.BETTER_AUTH_URL = 'http://localhost:3000'
  process.env.BETTER_AUTH_TRUSTED_ORIGINS = ''
  process.env.STORAGE_MODE = 'emulator'
  process.env.STORAGE_API_ENDPOINT = 'http://127.0.0.1:4443'
  process.env.STORAGE_PUBLIC_ENDPOINT = 'http://127.0.0.1:4443'
  process.env.STORAGE_BUCKET = 'user-files'
  process.env.DATABASE_URL = 'postgresql://alexhaase:alexhaase@127.0.0.1:5432/alexhaase'
  process.env.DB_CONNECTION_MODE = 'tcp'
  Reflect.deleteProperty(process.env, 'STORAGE_EMULATOR_HOST')
}

function unset(name: string): void {
  Reflect.deleteProperty(process.env, name)
}

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL)) unset(key)
  }
  Object.assign(process.env, ORIGINAL)
  resetConfigForTests()
})

describe('configuration boundaries', () => {
  it('rejects unrestricted signup in production', () => {
    baseEnv()
    process.env.DEPLOYMENT_ENV = 'production'
    process.env.ALLOW_UNRESTRICTED_SIGNUP = 'true'
    process.env.BETTER_AUTH_SECRET = 'a-production-secret-that-is-long-enough-for-auth'
    process.env.BETTER_AUTH_URL = 'https://alex.example'
    process.env.STORAGE_MODE = 'gcp'
    unset('STORAGE_API_ENDPOINT')
    unset('STORAGE_PUBLIC_ENDPOINT')
    unset('DATABASE_URL')
    process.env.DB_CONNECTION_MODE = 'cloud-sql'
    process.env.CLOUD_SQL_INSTANCE_CONNECTION_NAME = 'project:region:instance'
    process.env.DB_USER = 'app@project.iam'
    process.env.DB_NAME = 'alexhaase'
    process.env.GCP_PROJECT_ID = 'project'
    expect(() => loadConfig()).toThrow(/ALLOW_UNRESTRICTED_SIGNUP/)
  })

  it('rejects an emulator endpoint that points at Google', () => {
    baseEnv()
    process.env.STORAGE_API_ENDPOINT = 'https://storage.googleapis.com'
    expect(() => loadConfig()).toThrow(/Google APIs/)
  })

  it('requires an explicit storage mode', () => {
    baseEnv()
    unset('STORAGE_MODE')
    expect(() => loadConfig()).toThrow(/STORAGE_MODE/)
  })
})
