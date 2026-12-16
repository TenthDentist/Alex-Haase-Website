import { createError, getRouterParam } from 'h3'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { revokeCredential } from '../../services/credentials'

export default defineAuthenticatedEventHandler(async (event, user) => {
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing credential id.' })
  await revokeCredential(user, id)
  return { ok: true }
})