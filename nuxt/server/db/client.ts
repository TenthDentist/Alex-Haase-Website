import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import path from 'node:path'
import { loadConfig, type AppConfig } from '../infrastructure/config'
import { schema } from './schema'

const { Pool } = pg

export type Database = NodePgDatabase<typeof schema>

interface DatabaseResources {
  db: Database
  close: () => Promise<void>
}

const globalState = globalThis as typeof globalThis & {
  __alexHaaseDb?: DatabaseResources
}

async function openDatabase(config: AppConfig): Promise<DatabaseResources> {
  if (config.database.mode === 'tcp') {
    const pool = new Pool({
      connectionString: config.database.url,
      max: 3,
    })
    return {
      db: drizzle(pool, { schema }),
      close: async () => {
        await pool.end()
      },
    }
  }

  const { Connector, AuthTypes, IpAddressTypes } = await import('@google-cloud/cloud-sql-connector')
  const connector = new Connector()
  const options = await connector.getOptions({
    instanceConnectionName: config.database.instanceConnectionName,
    authType: AuthTypes.IAM,
    ipType: IpAddressTypes.PUBLIC,
  })
  const pool = new Pool({
    ...options,
    user: config.database.user,
    database: config.database.database,
    max: 3,
    // Shared-core Cloud SQL can take several seconds to accept an IAM login.
    connectionTimeoutMillis: 15_000,
  })
  return {
    db: drizzle(pool, { schema }),
    close: async () => {
      await pool.end()
      connector.close()
    },
  }
}

export async function getDb(): Promise<Database> {
  globalState.__alexHaaseDb ??= await openDatabase(loadConfig())
  return globalState.__alexHaaseDb.db
}

export async function closeDb(): Promise<void> {
  if (!globalState.__alexHaaseDb) return
  await globalState.__alexHaaseDb.close()
  globalState.__alexHaaseDb = undefined
}

export async function runMigrations(): Promise<void> {
  const db = await getDb()
  const folder = process.env.MIGRATIONS_FOLDER
    ? path.resolve(process.env.MIGRATIONS_FOLDER)
    : path.resolve(process.cwd(), 'drizzle')
  await migrate(db, { migrationsFolder: folder })
}

export function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>()
  let current: unknown = error
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current)
    if ('code' in current && current.code === '23505') return true
    current = 'cause' in current ? current.cause : undefined
  }
  return false
}
