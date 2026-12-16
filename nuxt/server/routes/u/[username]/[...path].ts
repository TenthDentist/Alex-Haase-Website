import type { H3Event } from 'h3'
import { createError, getRequestHeader, getRouterParam, sendStream, setResponseHeader, setResponseStatus } from 'h3'
import { canRead, resolveAccess } from '../../../../shared/access'
import { FILE_RESPONSE_CSP, contentDisposition, contentPolicyForName } from '../../../../shared/mime'
import { normalizeUsername } from '../../../../shared/accounts'
import { PathValidationError, objectKey, validateFilePath } from '../../../../shared/paths'
import { parseByteRange } from '../../../../shared/range'
import { defineOptionalAuthEventHandler } from '../../../auth/handlers'
import { rulesForOwner } from '../../../services/access'
import { getObjectStorage, ownerFromUsername } from '../../../services/files'

function deny(event: H3Event): '' {
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'x-content-type-options', 'nosniff')
  setResponseStatus(event, 404, 'Not found.')
  return ''
}

export default defineOptionalAuthEventHandler(async (event, actor) => {
  const method = event.method.toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') {
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed.' })
  }
  const username = normalizeUsername(getRouterParam(event, 'username') ?? '')
  const rawPath = getRouterParam(event, 'path') ?? ''
  if (!username || !rawPath || rawPath.endsWith('/')) return deny(event)

  let filePath: string
  try {
    filePath = validateFilePath(rawPath)
  }
  catch (error) {
    if (error instanceof PathValidationError) return deny(event)
    throw error
  }

  const owner = await ownerFromUsername(username)
  if (!owner) return deny(event)
  const decision = resolveAccess(await rulesForOwner(owner.id), filePath)
  if (!canRead(decision, actor?.id ?? null, owner.id)) return deny(event)

  const storage = getObjectStorage()
  const object = await storage.stat(objectKey(owner.id, filePath))
  if (!object) return deny(event)

  const range = parseByteRange(getRequestHeader(event, 'range'), object.size)
  const policy = contentPolicyForName(filePath)
  const filename = filePath.split('/').pop() ?? filePath
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'accept-ranges', 'bytes')
  setResponseHeader(event, 'x-content-type-options', 'nosniff')
  setResponseHeader(event, 'content-security-policy', FILE_RESPONSE_CSP)
  setResponseHeader(event, 'content-type', policy.contentType)
  setResponseHeader(event, 'content-disposition', contentDisposition(policy.inline ? 'inline' : 'attachment', filename))

  if (range.kind === 'invalid' || range.kind === 'unsatisfiable') {
    setResponseStatus(event, 416)
    setResponseHeader(event, 'content-range', `bytes */${object.size}`)
    return ''
  }

  const start = range.kind === 'partial' ? range.start : 0
  const end = range.kind === 'partial' ? range.end : Math.max(object.size - 1, 0)
  const length = object.size === 0 ? 0 : end - start + 1
  if (range.kind === 'partial') {
    setResponseStatus(event, 206)
    setResponseHeader(event, 'content-range', `bytes ${start}-${end}/${object.size}`)
  }
  setResponseHeader(event, 'content-length', length)
  if (method === 'HEAD' || length === 0) return ''
  return sendStream(event, await storage.read(object.key, { start, end }))
})
