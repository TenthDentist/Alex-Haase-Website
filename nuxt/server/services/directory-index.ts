import type { H3Event } from 'h3'
import {
  createError,
  getQuery,
  getRequestHeader,
  sendStream,
  setResponseHeader,
  setResponseStatus,
} from 'h3'
import type { AccessRule } from '../../shared/access'
import { canRead, resolveAccess } from '../../shared/access'
import { normalizeUsername } from '../../shared/accounts'
import { FILE_RESPONSE_CSP, contentDisposition, contentPolicyForName } from '../../shared/mime'
import {
  PathValidationError,
  directoryKey,
  isAddressablePath,
  objectKey,
  validateDirectoryPath,
  validateFilePath,
} from '../../shared/paths'
import { parseByteRange } from '../../shared/range'
import type { SessionUser } from '../auth/session'
import type { ObjectStorage, StoredObject } from '../infrastructure/storage/gcs'
import { loadConfig } from '../infrastructure/config'
import { rulesForOwner } from './access'
import { getObjectStorage, ownerFromUsername } from './files'

export interface DirectoryIndexBreadcrumb {
  label: string
  href: string
  readable: boolean
  current: boolean
}

export interface DirectoryIndexEntry {
  kind: 'file' | 'directory'
  name: string
  href: string
  size: number | null
  updatedAt: string | null
}

export interface DirectoryIndexPageData {
  username: string
  dirPath: string
  title: string
  breadcrumbs: DirectoryIndexBreadcrumb[]
  entries: DirectoryIndexEntry[]
  parentHref: string | null
  nextPageToken: string | null
}

const DIRECTORY_INDEX_CSP = 'default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'; frame-ancestors \'none\''
const MAX_PAGES = 50

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;')
}

export function encodePathSegments(path: string): string {
  if (path === '') return ''
  const trailingSlash = path.endsWith('/') ? '/' : ''
  const body = trailingSlash ? path.slice(0, -1) : path
  if (body === '') return trailingSlash
  return `${body.split('/').map(segment => encodeURIComponent(segment)).join('/')}${trailingSlash}`
}

export function userFileHref(username: string, relativePath: string): string {
  const userSegment = encodeURIComponent(username)
  if (relativePath === '') return `/u/${userSegment}/`
  return `/u/${userSegment}/${encodePathSegments(relativePath)}`
}

function formatHumanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

function formatUtcDate(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes} UTC`
}

const FOLDER_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>'
const FILE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>'

export function renderDirectoryIndexHtml(input: DirectoryIndexPageData): string {
  const pathLabel = `/u/${input.username}/`
  const crumbParts = input.breadcrumbs.map((crumb) => {
    const inner = escapeHtml(crumb.label)
    if (crumb.readable && !crumb.current) {
      return `<a href="${escapeHtml(crumb.href)}">${inner}</a>`
    }
    return `<span${crumb.current ? ' aria-current="page"' : ''}>${inner}</span>`
  }).join('<span class="sep">/</span>')

  const itemCount = input.entries.length

  let body: string
  if (itemCount === 0 && !input.parentHref) {
    body = '<p class="empty">This folder is empty</p>'
  }
  else {
    const rows: string[] = []
    if (input.parentHref) {
      rows.push(`<tr class="parent"><td colspan="3"><a href="${escapeHtml(input.parentHref)}">../</a></td></tr>`)
    }
    for (const entry of input.entries) {
      const icon = entry.kind === 'directory' ? FOLDER_ICON : FILE_ICON
      const iconClass = entry.kind === 'directory' ? 'icon folder' : 'icon'
      const nameHtml = entry.kind === 'directory'
        ? `<a href="${escapeHtml(entry.href)}">${escapeHtml(entry.name)}/</a>`
        : `<a href="${escapeHtml(entry.href)}">${escapeHtml(entry.name)}</a>`
      const sizeHtml = entry.kind === 'directory' ? '—' : escapeHtml(formatHumanSize(entry.size ?? 0))
      const updatedHtml = entry.kind === 'directory' ? '—' : escapeHtml(formatUtcDate(entry.updatedAt))
      rows.push(`<tr><td class="name"><span class="name-wrap"><span class="${iconClass}">${icon}</span>${nameHtml}</span></td><td class="num">${sizeHtml}</td><td class="num">${updatedHtml}</td></tr>`)
    }
    if (itemCount === 0) {
      rows.push('<tr><td colspan="3" class="empty-row">This folder is empty</td></tr>')
    }
    body = `<table><thead><tr><th>Name</th><th class="num">Size</th><th class="num">Updated</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
  }

  const footer = input.nextPageToken
    ? `<footer><a href="?pageToken=${escapeHtml(encodeURIComponent(input.nextPageToken))}">Next page</a></footer>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #f8fafc;
    color: #0f172a;
    line-height: 1.5;
    min-height: 100vh;
  }
  a { color: #0f172a; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .top {
    position: sticky; top: 0; z-index: 10;
    background: rgba(248, 250, 252, 0.95);
    border-bottom: 1px solid #e2e8f0;
    backdrop-filter: blur(8px);
    padding: 0.75rem 1.25rem;
    display: flex; align-items: baseline; gap: 0.75rem; flex-wrap: wrap;
  }
  .top .brand { font-weight: 600; }
  .top .path { color: #64748b; font-size: 0.875rem; }
  main { max-width: 56rem; margin: 0 auto; padding: 1.5rem 1.25rem 3rem; }
  .card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
    overflow: hidden;
  }
  .toolbar {
    display: flex; align-items: center; justify-content: space-between; gap: 1rem;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid #e2e8f0;
  }
  .toolbar h1 { margin: 0; font-size: 1.125rem; font-weight: 600; }
  .badge {
    font-size: 0.75rem; font-weight: 500; color: #64748b;
    background: #f1f5f9; border: 1px solid #e2e8f0;
    border-radius: 9999px; padding: 0.125rem 0.5rem;
  }
  nav.crumb {
    padding: 0.75rem 1.25rem;
    border-bottom: 1px solid #e2e8f0;
    font-size: 0.875rem;
    color: #64748b;
  }
  nav.crumb .sep { margin: 0 0.25rem; color: #cbd5e1; user-select: none; }
  nav.crumb a { color: #475569; }
  nav.crumb span[aria-current="page"] { color: #0f172a; font-weight: 500; }
  table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
  th {
    text-align: left; font-weight: 500; color: #64748b;
    padding: 0.625rem 1.25rem;
    border-bottom: 1px solid #e2e8f0;
    background: #f8fafc;
  }
  td { padding: 0.625rem 1.25rem; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  tr.parent td { color: #64748b; }
  td.name .name-wrap { display: inline-flex; align-items: center; gap: 0.5rem; }
  td.name .icon { display: inline-flex; color: #94a3b8; flex-shrink: 0; }
  td.name .icon.folder { color: #d97706; }
  th.num, td.num { text-align: right; }
  td.num { font-variant-numeric: tabular-nums; color: #64748b; white-space: nowrap; }
  th:nth-child(2), td:nth-child(2) { width: 7rem; }
  th:nth-child(3), td:nth-child(3) { width: 11rem; }
  .empty, .empty-row { text-align: center; color: #64748b; padding: 3rem 1.25rem; margin: 0; }
  footer {
    padding: 0.75rem 1.25rem;
    border-top: 1px solid #e2e8f0;
    font-size: 0.875rem;
    text-align: right;
  }
  footer a { color: #475569; font-weight: 500; }
  @media (max-width: 640px) {
    th:nth-child(3), td:nth-child(3) { display: none; }
  }
</style>
</head>
<body>
<header class="top">
  <a class="brand" href="/">Alex Haase</a>
  <span class="path">${escapeHtml(pathLabel)}</span>
</header>
<main>
  <article class="card">
    <div class="toolbar">
      <h1>${escapeHtml(input.title)}</h1>
      <span class="badge">${escapeHtml(String(itemCount))} item${itemCount === 1 ? '' : 's'}</span>
    </div>
    <nav class="crumb" aria-label="Folder">${crumbParts}</nav>
    ${body}
    ${footer}
  </article>
</main>
</body>
</html>`
}

function deny(event: H3Event): '' {
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'x-content-type-options', 'nosniff')
  setResponseStatus(event, 404, 'Not found.')
  return ''
}

function entryName(path: string): string {
  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path
  return trimmed.split('/').pop() ?? trimmed
}

async function directoryExists(storage: ObjectStorage, ownerId: string, dirPath: string): Promise<boolean> {
  const prefixKey = directoryKey(ownerId, dirPath)
  if (await storage.stat(prefixKey)) return true
  const page = await storage.list(prefixKey)
  return page.objects.length > 0 || page.prefixes.length > 0
}

async function serveReadableFile(
  event: H3Event,
  storage: ObjectStorage,
  object: StoredObject,
  filePath: string,
  method: string,
): Promise<unknown> {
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
}

interface VisibleEntry {
  kind: 'file' | 'directory'
  name: string
  href: string
  size: number | null
  updatedAt: string | null
}

function relativeChildPath(ownerId: string, key: string): string {
  const prefix = `${ownerId}/`
  return key.startsWith(prefix) ? key.slice(prefix.length) : key
}

async function serveDirectoryIndex(
  event: H3Event,
  owner: SessionUser,
  actorId: string | null,
  rules: readonly AccessRule[],
  dirPath: string,
  method: string,
): Promise<unknown> {
  if (!canRead(resolveAccess(rules, dirPath), actorId, owner.id)) return deny(event)

  const query = getQuery(event)
  const rawToken = query.pageToken
  const pageToken = typeof rawToken === 'string' && rawToken.length > 0 ? rawToken : undefined

  const storage = getObjectStorage()
  const targetPageSize = loadConfig().deploymentEnv === 'test' ? 2 : 200
  const prefixKey = directoryKey(owner.id, dirPath)
  const visibleEntries: VisibleEntry[] = []
  let hadRawContent = false
  let cursor: string | undefined = pageToken
  let responseNextPageToken: string | null = null
  let pages = 0

  while (pages < MAX_PAGES) {
    const page = await storage.list(prefixKey, cursor)
    pages += 1
    hadRawContent = hadRawContent || page.objects.length > 0 || page.prefixes.length > 0

    for (const key of page.prefixes) {
      const childPath = relativeChildPath(owner.id, key)
      if (!isAddressablePath(childPath)) continue
      if (!canRead(resolveAccess(rules, childPath), actorId, owner.id)) continue
      visibleEntries.push({
        kind: 'directory',
        name: entryName(childPath),
        href: userFileHref(owner.username, childPath),
        size: null,
        updatedAt: null,
      })
    }

    for (const obj of page.objects) {
      const childPath = relativeChildPath(owner.id, obj.key)
      if (!isAddressablePath(childPath)) continue
      if (!canRead(resolveAccess(rules, childPath), actorId, owner.id)) continue
      visibleEntries.push({
        kind: 'file',
        name: entryName(childPath),
        href: userFileHref(owner.username, childPath),
        size: obj.size,
        updatedAt: obj.updatedAt,
      })
    }

    responseNextPageToken = page.nextPageToken
    cursor = page.nextPageToken ?? undefined
    if (!cursor || visibleEntries.length >= targetPageSize) break
  }

  if (!pageToken && !hadRawContent && dirPath !== '') {
    const marker = await storage.stat(prefixKey)
    if (!marker) return deny(event)
  }

  visibleEntries.sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1
    return left.name.localeCompare(right.name)
  })

  const breadcrumbs: DirectoryIndexBreadcrumb[] = [
    {
      label: owner.username,
      href: userFileHref(owner.username, ''),
      readable: canRead(resolveAccess(rules, ''), actorId, owner.id),
      current: dirPath === '',
    },
  ]

  if (dirPath !== '') {
    const segments = dirPath.slice(0, -1).split('/')
    let cumulative = ''
    for (const segment of segments) {
      cumulative = `${cumulative}${segment}/`
      breadcrumbs.push({
        label: segment,
        href: userFileHref(owner.username, cumulative),
        readable: canRead(resolveAccess(rules, cumulative), actorId, owner.id),
        current: cumulative === dirPath,
      })
    }
  }

  let parentHref: string | null = null
  if (dirPath !== '') {
    const segments = dirPath.slice(0, -1).split('/').filter(Boolean)
    const parentPath = segments.length <= 1 ? '' : `${segments.slice(0, -1).join('/')}/`
    if (canRead(resolveAccess(rules, parentPath), actorId, owner.id)) {
      parentHref = userFileHref(owner.username, parentPath)
    }
  }

  const title = dirPath === '' ? `${owner.username}/` : dirPath

  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'x-content-type-options', 'nosniff')
  setResponseHeader(event, 'referrer-policy', 'no-referrer')
  setResponseHeader(event, 'content-security-policy', DIRECTORY_INDEX_CSP)
  setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
  setResponseStatus(event, 200)

  if (method === 'HEAD') return ''

  return renderDirectoryIndexHtml({
    username: owner.username,
    dirPath,
    title,
    breadcrumbs,
    entries: visibleEntries,
    parentHref,
    nextPageToken: visibleEntries.length > 0 ? responseNextPageToken : null,
  })
}

export async function serveUserPath(
  event: H3Event,
  actor: SessionUser | null,
  usernameParam: string,
  rawPath: string,
): Promise<unknown> {
  const method = event.method.toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') {
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed.' })
  }

  const username = normalizeUsername(usernameParam)
  if (!username) return deny(event)

  const owner = await ownerFromUsername(username)
  if (!owner) return deny(event)

  const rules = await rulesForOwner(owner.id)
  const actorId = actor?.id ?? null
  const urlPath = event.path.split('?')[0] ?? ''
  const hasTrailingSlash = urlPath.endsWith('/')

  if (rawPath === '' || hasTrailingSlash || rawPath.endsWith('/')) {
    const dirInput = rawPath === '' ? '' : (rawPath.endsWith('/') ? rawPath : `${rawPath}/`)
    let dirPath: string
    try {
      dirPath = validateDirectoryPath(dirInput)
    }
    catch (error) {
      if (error instanceof PathValidationError) return deny(event)
      throw error
    }
    return serveDirectoryIndex(event, owner, actorId, rules, dirPath, method)
  }

  let filePath: string
  try {
    filePath = validateFilePath(rawPath)
  }
  catch (error) {
    if (error instanceof PathValidationError) return deny(event)
    throw error
  }

  const storage = getObjectStorage()
  if (canRead(resolveAccess(rules, filePath), actorId, owner.id)) {
    const object = await storage.stat(objectKey(owner.id, filePath))
    if (object) {
      return serveReadableFile(event, storage, object, filePath, method)
    }
  }

  const dirPath = `${filePath}/`
  if (!canRead(resolveAccess(rules, dirPath), actorId, owner.id)) return deny(event)

  if (!(await directoryExists(storage, owner.id, dirPath))) return deny(event)

  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'x-content-type-options', 'nosniff')
  setResponseStatus(event, 302)
  setResponseHeader(event, 'location', userFileHref(owner.username, dirPath))
  return ''
}

export async function serveUserRoot(
  event: H3Event,
  actor: SessionUser | null,
  usernameParam: string,
): Promise<unknown> {
  const pathOnly = event.path.split('?')[0] ?? ''
  if (!pathOnly.endsWith('/')) {
    const method = event.method.toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      throw createError({ statusCode: 405, statusMessage: 'Method not allowed.' })
    }
    const username = normalizeUsername(usernameParam)
    if (!username) return deny(event)
    const owner = await ownerFromUsername(username)
    if (!owner) return deny(event)
    const rules = await rulesForOwner(owner.id)
    const actorId = actor?.id ?? null
    if (!canRead(resolveAccess(rules, ''), actorId, owner.id)) return deny(event)
    setResponseHeader(event, 'cache-control', 'no-store')
    setResponseHeader(event, 'x-content-type-options', 'nosniff')
    setResponseStatus(event, 302)
    setResponseHeader(event, 'location', userFileHref(owner.username, ''))
    return ''
  }
  return serveUserPath(event, actor, usernameParam, '')
}