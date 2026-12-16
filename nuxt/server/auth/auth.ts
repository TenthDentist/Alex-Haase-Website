import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { username } from 'better-auth/plugins'
import { isEmailAllowlisted, normalizeEmail, normalizeUsername, usernameRejection } from '../../shared/accounts'
import { getDb, type Database } from '../db/client'
import { account, session, user, verification } from '../db/schema'
import { loadConfig, type AppConfig } from '../infrastructure/config'

function createAuth(db: Database, config: AppConfig) {
  return betterAuth({
    baseURL: config.authUrl,
    secret: config.authSecret,
    trustedOrigins: config.trustedOrigins,
    advanced: {
      useSecureCookies: config.secureCookies,
      defaultCookieAttributes: {
        sameSite: 'lax',
      },
    },
    rateLimit: {
      enabled: config.deploymentEnv === 'production',
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
    },
    user: {
      validateUserInfo(data) {
        if (config.allowUnrestrictedSignup) return
        const email = typeof data.user.email === 'string' ? data.user.email : ''
        if (!isEmailAllowlisted(email)) {
          return {
            error: 'registration_restricted',
            errorDescription: 'Registration is limited to approved email addresses.',
          }
        }
      },
    },
    databaseHooks: {
      user: {
        create: {
          async before(record) {
            const email = normalizeEmail(typeof record.email === 'string' ? record.email : '')
            if (!config.allowUnrestrictedSignup && !isEmailAllowlisted(email)) {
              throw new APIError('FORBIDDEN', { message: 'Registration is limited to approved email addresses.' })
            }
            const requested = typeof record.username === 'string' ? record.username : null
            if (!requested) throw new APIError('BAD_REQUEST', { message: 'Username is required.' })
            const reason = usernameRejection(requested)
            if (reason) throw new APIError('BAD_REQUEST', { message: reason })
            return {
              data: {
                ...record,
                email,
                username: normalizeUsername(requested),
              },
            }
          },
        },
        update: {
          async before(record) {
            if (typeof record.email === 'string') {
              throw new APIError('BAD_REQUEST', { message: 'Email changes are disabled.' })
            }
          },
        },
      },
    },
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    plugins: [
      username({
        displayUsername: false,
        immutableUsername: true,
        minUsernameLength: 3,
        maxUsernameLength: 30,
        usernameNormalization: normalizeUsername,
        validationOrder: { username: 'post-normalization' },
        usernameValidator: (value) => usernameRejection(value) === null,
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-up/email') return
        const body = ctx.body
        const requested = body && typeof body === 'object' && 'username' in body ? body.username : null
        const reason = typeof requested === 'string' ? usernameRejection(requested) : 'Username is required.'
        if (reason) throw new APIError('BAD_REQUEST', { message: reason })
      }),
    },
  })
}

let cached: ReturnType<typeof createAuth> | null = null

export async function getAuth() {
  if (cached) return cached
  cached = createAuth(await getDb(), loadConfig())
  return cached
}
