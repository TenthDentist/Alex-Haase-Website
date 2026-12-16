import { createError, getQuery } from 'h3'
import { z } from 'zod'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { listFiles } from '../../services/files'

const querySchema = z.object({
  prefix: z.string().optional(),
  pageToken: z.string().max(2048).optional(),
})

export default defineAuthenticatedEventHandler(async (event, user) => {
  const parsed = querySchema.safeParse(getQuery(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid listing query.' })
  return listFiles(user, parsed.data.prefix ?? '', parsed.data.pageToken)
})
