import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { listAccessRules } from '../../services/access'

export default defineAuthenticatedEventHandler(async (_event, user) => {
  return { rules: await listAccessRules(user) }
})
