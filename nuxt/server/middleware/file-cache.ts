import { defineEventHandler, setResponseHeader } from 'h3'

export default defineEventHandler((event) => {
  const path = event.path.split('?')[0] ?? ''
  if (!path.startsWith('/u/')) return
  setResponseHeader(event, 'cache-control', 'no-store')
})
