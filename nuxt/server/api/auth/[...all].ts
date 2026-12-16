import { defineEventHandler, toWebRequest } from 'h3'
import { getAuth } from '../../auth/auth'

export default defineEventHandler(async (event) => {
  const auth = await getAuth()
  return auth.handler(toWebRequest(event))
})
