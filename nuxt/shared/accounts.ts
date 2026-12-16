export const SIGNUP_ALLOWLIST = [
  'alex@alex-haase.com',
  'danielellisdevelopment@gmail.com',
] as const

const ALLOWED_EMAILS = new Set<string>(SIGNUP_ALLOWLIST)

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isEmailAllowlisted(email: string): boolean {
  return ALLOWED_EMAILS.has(normalizeEmail(email))
}

export const RESERVED_USERNAMES = new Set([
  'about',
  'access',
  'account',
  'admin',
  'api',
  'assets',
  'auth',
  'content',
  'credentials',
  'favicon.ico',
  'files',
  'health',
  'login',
  'logout',
  'me',
  'nuxt',
  'public',
  'register',
  'robots.txt',
  'server',
  'signup',
  'static',
  'u',
  'user',
  'users',
  'www',
])

const USERNAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function normalizeUsername(username: string): string {
  return username.normalize('NFC').trim().toLowerCase()
}

export function usernameRejection(username: string): string | null {
  const normalized = normalizeUsername(username)
  if (normalized.length < 3 || normalized.length > 30) {
    return 'Username must be 3–30 characters.'
  }
  if (!USERNAME_PATTERN.test(normalized)) {
    return 'Username may contain lowercase letters, numbers, and single hyphens.'
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return 'This username is reserved.'
  }
  return null
}
