import { createError, readBody } from 'h3'
import { z } from 'zod'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { createDirectory } from '../../services/files'

const bodySchema = z.object({
  path: z.string().min(1).max(1024),
})

export default defineAuthenticatedEventHandler(async (event, user) => {
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Choose a folder path.' })
  return createDirectory(user, parsed.data.path)
})
