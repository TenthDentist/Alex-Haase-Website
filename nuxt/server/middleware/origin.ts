import { defineEventHandler } from 'h3'
import { assertTrustedOrigin } from '../utils/http'

export default defineEventHandler((event) => {
  const path = event.path.split('?')[0] ?? ''
  if (!path.startsWith('/api/')) return
  assertTrustedOrigin(event)
})
