import { createError, getRouterParam } from 'h3'
import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { deleteOwnedPath } from '../../services/files'

export default defineAuthenticatedEventHandler(async (event, user) => {
  const path = getRouterParam(event, 'path')
  if (!path || path.endsWith('/')) {
    throw createError({ statusCode: 400, statusMessage: 'Use the delete action for folders.' })
  }
  await deleteOwnedPath(user, path)
  return { ok: true }
})
