import { createError, getRequestHeader, type H3Event } from 'h3'
import { getSessionUser, type SessionUser } from '../auth/session'
import { loadConfig } from '../infrastructure/config'

export async function requireUser(event: H3Event): Promise<SessionUser> {
  const user = await getSessionUser(event)
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: 'Sign in required.' })
  }
  return user
}

export function assertTrustedOrigin(event: H3Event): void {
  const method = event.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return
  const origin = getRequestHeader(event, 'origin')
  if (!origin) {
    throw createError({ statusCode: 403, statusMessage: 'Missing origin.' })
  }
  const config = loadConfig()
  if (!config.trustedOrigins.includes(origin)) {
    throw createError({ statusCode: 403, statusMessage: 'Untrusted origin.' })
  }
}
