import { createError, getRequestHeader, readBody } from 'h3'
import { z } from 'zod'
import { MAX_UPLOAD_BATCH } from '../../../shared/uploads'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { loadConfig } from '../../infrastructure/config'
import { createUploadSessions } from '../../services/files'

const bodySchema = z.object({
  files: z.array(z.object({
    path: z.string().min(1).max(1024),
    size: z.number().int().nonnegative(),
  })).min(1).max(MAX_UPLOAD_BATCH),
})

export default defineAuthenticatedEventHandler(async (event, user) => {
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid upload request.' })
  const origin = getRequestHeader(event, 'origin')
  const config = loadConfig()
  if (!origin || !config.trustedOrigins.includes(origin)) {
    throw createError({ statusCode: 403, statusMessage: 'Untrusted origin.' })
  }
  return {
    files: await createUploadSessions(user, parsed.data.files, origin),
  }
})
