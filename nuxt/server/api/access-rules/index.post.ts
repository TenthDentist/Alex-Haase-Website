import { createError, readBody } from 'h3'
import { z } from 'zod'
import { VISIBILITIES } from '../../../shared/access'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { createAccessRule } from '../../services/access'

const bodySchema = z.object({
  path: z.string().max(1024),
  visibility: z.enum(VISIBILITIES),
  readers: z.array(z.string().min(1).max(30)).max(50).default([]),
})

export default defineAuthenticatedEventHandler(async (event, user) => {
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid access rule.' })
  return createAccessRule(user, parsed.data)
})
