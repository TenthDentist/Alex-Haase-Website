import { createError, readBody } from 'h3'
import { z } from 'zod'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { issueCredential } from '../../services/credentials'

const bodySchema = z.object({
  label: z.string().min(1).max(80),
})

export default defineAuthenticatedEventHandler(async (event, user) => {
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Choose a credential label.' })
  return issueCredential(user, parsed.data.label)
})
