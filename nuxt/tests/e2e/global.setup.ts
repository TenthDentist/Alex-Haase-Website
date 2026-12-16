import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as setup } from '@playwright/test'
import pg from 'pg'
import { migrateDatabaseUrl } from './env'
import { assertSafeTestTarget } from './safety'
import { createObjectStorage } from '../../server/infrastructure/storage/gcs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const databaseUrl = process.env.DATABASE_URL ?? ''
const storageEndpoint = process.env.STORAGE_API_ENDPOINT ?? ''

function compose(args: string[], env: NodeJS.ProcessEnv = {}): void {
  execFileSync('docker', [
    'compose',
    '-p',
    'alexhaase-test',
    '-f',
    'compose.yaml',
    '-f',
    'compose.test.yaml',
    ...args,
  ], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
}

setup('migrate a fresh database twice, then reset test data', async () => {
  assertSafeTestTarget(databaseUrl, storageEndpoint)
  const admin = new pg.Client({ connectionString: databaseUrl.replace(/\/alexhaase_test$/, '/postgres') })
  await admin.connect()
  await admin.query(`
    SELECT pg_terminate_backend(pid)
    FROM pg_stat_activity
    WHERE datname = 'alexhaase_migrate' AND pid <> pg_backend_pid()
  `)
  await admin.query('DROP DATABASE IF EXISTS alexhaase_migrate')
  await admin.query('CREATE DATABASE alexhaase_migrate')
  await admin.end()

  const migrateArgs = ['run', '--rm', '--no-deps', '-e', `DATABASE_URL=${migrateDatabaseUrl}`, 'migrate']
  compose(migrateArgs)
  compose(migrateArgs)

  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 })
  await pool.query('TRUNCATE TABLE "user" CASCADE')
  await pool.end()
  const storage = createObjectStorage()
  await storage.ensureBucket()
  await storage.emptyBucket()
})
