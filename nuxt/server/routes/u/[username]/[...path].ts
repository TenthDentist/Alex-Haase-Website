import { getRouterParam } from 'h3'
import { defineOptionalAuthEventHandler } from '../../../auth/handlers'
import { serveUserPath } from '../../../services/directory-index'

export default defineOptionalAuthEventHandler(async (event, actor) => {
  const username = getRouterParam(event, 'username') ?? ''
  const rawPath = getRouterParam(event, 'path') ?? ''
  return serveUserPath(event, actor, username, rawPath)
})