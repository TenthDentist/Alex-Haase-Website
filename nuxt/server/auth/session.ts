import type { H3Event } from 'h3'
import { getAuth } from './auth'

export interface SessionUser {
  id: string
  email: string
  name: string
  username: string
}

function readUsername(user: object): string | null {
  if (!('username' in user) || typeof user.username !== 'string' || user.username.length === 0) return null
  return user.username
}

export async function getSessionUser(event: H3Event): Promise<SessionUser | null> {
  const auth = await getAuth()
  const session = await auth.api.getSession({ headers: event.headers })
  if (!session?.user) return null
  const username = readUsername(session.user)
  if (!username) return null
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    username,
  }
}
