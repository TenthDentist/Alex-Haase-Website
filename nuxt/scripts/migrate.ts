import { closeDb, runMigrations } from '../server/db/client'

await runMigrations()
await closeDb()
