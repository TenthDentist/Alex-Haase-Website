import { defineEventHandler, type H3Event } from 'h3'
import { getSessionUser, type SessionUser } from './session'
import { requireUser } from '../utils/http'

export function defineAuthenticatedEventHandler<Response>(
  handler: (event: H3Event, user: SessionUser) => Response | Promise<Response>,
) {
  return defineEventHandler(async (event) => {
    const user = await requireUser(event)
    return await handler(event, user)
  })
}

export function defineOptionalAuthEventHandler<Response>(
  handler: (event: H3Event, user: SessionUser | null) => Response | Promise<Response>,
) {
  return defineEventHandler(async (event) => {
    const user = await getSessionUser(event)
    return await handler(event, user)
  })
}
