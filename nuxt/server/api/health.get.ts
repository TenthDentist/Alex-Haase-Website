import { defineEventHandler, setResponseStatus } from 'h3'
import { sql } from 'drizzle-orm'
import { getDb } from '../db/client'
import { loadConfig } from '../infrastructure/config'
import { getObjectStorage } from '../services/files'

export default defineEventHandler(async (event) => {
  const config = loadConfig()
  let database: boolean
  let storage: boolean
  try {
    const db = await getDb()
    await db.execute(sql`select 1`)
    database = true
  }
  catch {
    database = false
  }
  try {
    await getObjectStorage().ensureBucket()
    storage = true
  }
  catch {
    storage = false
  }
  const ok = database && storage
  setResponseStatus(event, ok ? 200 : 503)
  return {
    ok,
    database,
    storage,
    runtime: config.appRuntime,
  }
})
