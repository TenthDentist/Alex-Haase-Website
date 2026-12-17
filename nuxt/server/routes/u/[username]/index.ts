import { getRouterParam } from 'h3'
import { defineOptionalAuthEventHandler } from '../../../auth/handlers'
import { serveUserRoot } from '../../../services/directory-index'

export default defineOptionalAuthEventHandler(async (event, actor) => {
  const username = getRouterParam(event, 'username') ?? ''
  return serveUserRoot(event, actor, username)
})