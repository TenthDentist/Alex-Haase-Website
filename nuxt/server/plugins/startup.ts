import { defineNitroPlugin } from '#imports'
import { closeDb } from '../db/client'
import { getAuth } from '../auth/auth'
import { getObjectStorage } from '../services/files'

export default defineNitroPlugin(async (nitroApp) => {
  if (import.meta.prerender) return
  await getAuth()
  await getObjectStorage().ensureBucket()
  nitroApp.hooks.hookOnce('close', async () => {
    await closeDb()
  })
})
