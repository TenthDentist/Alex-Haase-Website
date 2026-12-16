import { createError, getRouterParam, readBody } from 'h3'
import { z } from 'zod'
import { VISIBILITIES } from '../../../shared/access'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { updateAccessRule } from '../../services/access'

const bodySchema = z.object({
  visibility: z.enum(VISIBILITIES),
  readers: z.array(z.string().min(1).max(30)).max(50).default([]),
})

export default defineAuthenticatedEventHandler(async (event, user) => {
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing access rule id.' })
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid access rule.' })
  return updateAccessRule(user, id, parsed.data)
})
