export const MAX_PATH_LENGTH = 1024
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

function hasDisallowedCharacter(path: string): boolean {
  for (const character of path) {
    const code = character.codePointAt(0) ?? 0
    if (code <= 0x1f || code === 0x7f) return true
    if (code >= 0x200b && code <= 0x200f) return true
    if (code >= 0x202a && code <= 0x202e) return true
    if (code >= 0x2066 && code <= 0x2069) return true
  }
  return false
}

export class PathValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PathValidationError'
  }
}

function rejectDisallowedCharacters(path: string): void {
  if (path.includes('\0')) {
    throw new PathValidationError('Path contains a null byte.')
  }
  if (path.includes('\\')) {
    throw new PathValidationError('Path contains a backslash.')
  }
  if (hasDisallowedCharacter(path)) {
    throw new PathValidationError('Path contains a disallowed control character.')
  }
}

function validateSegments(path: string): void {
  const body = path.endsWith('/') ? path.slice(0, -1) : path
  if (body.length === 0) {
    throw new PathValidationError('Path is empty.')
  }
  const segments = body.split('/')
  for (const segment of segments) {
    if (segment.length === 0) {
      throw new PathValidationError('Path contains an empty segment.')
    }
    if (segment === '.' || segment === '..') {
      throw new PathValidationError('Path contains a relative segment.')
    }
    if (segment.endsWith(' ') || segment.endsWith('.')) {
      throw new PathValidationError('Path segments cannot end with a space or period.')
    }
    if (/[<>:"|?*]/.test(segment)) {
      throw new PathValidationError('Path contains a reserved character.')
    }
  }
}

export function assertUserId(userId: string): string {
  if (!USER_ID_PATTERN.test(userId)) {
    throw new PathValidationError('User id cannot be used as a storage prefix.')
  }
  return userId
}

/** Validate a relative object path. Directory paths must already end with `/`. */
export function validateRelativePath(input: string, options?: { directory?: boolean }): string {
  if (input.length > MAX_PATH_LENGTH) {
    throw new PathValidationError('Path is too long.')
  }
  rejectDisallowedCharacters(input)
  if (input.startsWith('/')) {
    throw new PathValidationError('Path must be relative.')
  }
  if (options?.directory) {
    if (input !== '' && !input.endsWith('/')) {
      throw new PathValidationError('Directory paths must end with /.')
    }
    if (input === '') return ''
  }
  else if (input.length === 0 || input.endsWith('/')) {
    throw new PathValidationError('Expected a file path.')
  }
  validateSegments(input)
  return input
}

export function validateFilePath(input: string): string {
  return validateRelativePath(input)
}

export function validateDirectoryPath(input: string): string {
  return validateRelativePath(input, { directory: true })
}

export function validateRulePath(input: string): string {
  if (input === '') return ''
  if (input.endsWith('/')) return validateDirectoryPath(input)
  return validateFilePath(input)
}

export function objectKey(userId: string, filePath: string): string {
  return `${assertUserId(userId)}/${validateFilePath(filePath)}`
}

export function directoryKey(userId: string, directoryPath: string): string {
  return `${assertUserId(userId)}/${validateDirectoryPath(directoryPath)}`
}

export function isAddressablePath(path: string): boolean {
  try {
    if (path.endsWith('/')) validateDirectoryPath(path)
    else validateFilePath(path)
    return true
  }
  catch {
    return false
  }
}
