import { defineAuthenticatedEventHandler } from '../../auth/handlers'
import { credentialAvailability, listCredentials } from '../../services/credentials'

export default defineAuthenticatedEventHandler(async (_event, user) => {
  return {
    ...credentialAvailability(),
    credentials: await listCredentials(user),
  }
})
