import { createError, getRouterParam } from 'h3'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { deleteAccessRule } from '../../services/access'

export default defineAuthenticatedEventHandler(async (event, user) => {
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing access rule id.' })
  await deleteAccessRule(user, id)
  return { ok: true }
})
