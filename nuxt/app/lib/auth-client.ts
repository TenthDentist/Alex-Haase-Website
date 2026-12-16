import { usernameClient } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/vue'

const plugins = [usernameClient({ displayUsername: false })]

function createClient(baseURL: string) {
  return createAuthClient({
    baseURL,
    plugins,
  })
}

type AuthClient = ReturnType<typeof createClient>

let browserClient: AuthClient | undefined

export function useAuthClient(): AuthClient {
  if (import.meta.client) {
    browserClient ??= createClient(window.location.origin)
    return browserClient
  }
  return createClient(useRequestURL().origin)
}
