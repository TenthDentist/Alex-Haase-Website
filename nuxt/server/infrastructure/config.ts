export type DeploymentEnv = 'local' | 'test' | 'production'

interface TcpDatabaseConfig {
  mode: 'tcp'
  url: string
}

interface CloudSqlDatabaseConfig {
  mode: 'cloud-sql'
  instanceConnectionName: string
  user: string
  database: string
}

interface EmulatorStorageConfig {
  mode: 'emulator'
  projectId: string
  bucket: string
  apiEndpoint: string
  publicEndpoint: string
}

interface GcpStorageConfig {
  mode: 'gcp'
  projectId: string
  bucket: string
  location: string
}

export interface AppConfig {
  deploymentEnv: DeploymentEnv
  appRuntime: string
  allowUnrestrictedSignup: boolean
  authSecret: string
  authUrl: string
  trustedOrigins: string[]
  secureCookies: boolean
  database: TcpDatabaseConfig | CloudSqlDatabaseConfig
  storage: EmulatorStorageConfig | GcpStorageConfig
}

let cached: AppConfig | null = null

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required environment variable ${name}.`)
  return value
}

function deploymentEnv(): DeploymentEnv {
  const value = required('DEPLOYMENT_ENV')
  if (value === 'local' || value === 'test' || value === 'production') return value
  throw new Error('DEPLOYMENT_ENV must be local, test, or production.')
}

function assertLoopbackFree(endpoint: string, label: string): URL {
  let url: URL
  try {
    url = new URL(endpoint)
  }
  catch {
    throw new Error(`${label} must be an absolute URL.`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${label} must use http or https.`)
  }
  if (url.hostname === 'storage.googleapis.com' || url.hostname.endsWith('.googleapis.com')) {
    throw new Error(`${label} must not point at Google APIs.`)
  }
  return url
}

export function loadConfig(): AppConfig {
  if (cached) return cached
  const env = deploymentEnv()
  const unrestricted = process.env.ALLOW_UNRESTRICTED_SIGNUP === 'true'
  if (unrestricted && env === 'production') {
    throw new Error('Refusing to start: ALLOW_UNRESTRICTED_SIGNUP cannot be enabled when DEPLOYMENT_ENV=production.')
  }
  if (unrestricted && env !== 'local' && env !== 'test') {
    throw new Error('Refusing to start: unrestricted signup requires DEPLOYMENT_ENV=local or test.')
  }

  const authSecret = required('BETTER_AUTH_SECRET')
  if (authSecret.length < 32) {
    throw new Error('BETTER_AUTH_SECRET must be at least 32 characters.')
  }
  if (env === 'production' && /local|test|example|changeme/i.test(authSecret)) {
    throw new Error('Refusing to start with a development auth secret in production.')
  }

  const authUrl = required('BETTER_AUTH_URL').replace(/\/$/, '')
  const extraOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
    .split(',')
    .map(origin => origin.trim())
    .filter(origin => origin.length > 0)
  const trustedOrigins = [...new Set([authUrl, ...extraOrigins])]

  const databaseMode = process.env.DB_CONNECTION_MODE ?? 'tcp'
  let database: AppConfig['database']
  if (databaseMode === 'tcp') {
    const url = required('DATABASE_URL')
    if (url.startsWith('postgres://') === false && url.startsWith('postgresql://') === false) {
      throw new Error('DATABASE_URL must be a PostgreSQL connection string.')
    }
    database = { mode: 'tcp', url }
  }
  else if (databaseMode === 'cloud-sql') {
    if (process.env.DATABASE_URL) {
      throw new Error('DB_CONNECTION_MODE=cloud-sql must not set DATABASE_URL.')
    }
    database = {
      mode: 'cloud-sql',
      instanceConnectionName: required('CLOUD_SQL_INSTANCE_CONNECTION_NAME'),
      user: required('DB_USER'),
      database: required('DB_NAME'),
    }
  }
  else {
    throw new Error('DB_CONNECTION_MODE must be tcp or cloud-sql.')
  }

  const storageMode = required('STORAGE_MODE')
  const bucket = required('STORAGE_BUCKET')
  let storage: AppConfig['storage']
  if (storageMode === 'emulator') {
    if (process.env.STORAGE_EMULATOR_HOST && process.env.STORAGE_EMULATOR_HOST !== process.env.STORAGE_API_ENDPOINT) {
      throw new Error('STORAGE_EMULATOR_HOST must match STORAGE_API_ENDPOINT when both are set.')
    }
    const apiEndpoint = assertLoopbackFree(required('STORAGE_API_ENDPOINT'), 'STORAGE_API_ENDPOINT').toString().replace(/\/$/, '')
    const publicEndpoint = assertLoopbackFree(required('STORAGE_PUBLIC_ENDPOINT'), 'STORAGE_PUBLIC_ENDPOINT').toString().replace(/\/$/, '')
    storage = {
      mode: 'emulator',
      projectId: process.env.GCP_PROJECT_ID?.trim() || 'local-project',
      bucket,
      apiEndpoint,
      publicEndpoint,
    }
  }
  else if (storageMode === 'gcp') {
    if (process.env.STORAGE_API_ENDPOINT || process.env.STORAGE_EMULATOR_HOST) {
      throw new Error('STORAGE_MODE=gcp must not set a storage emulator endpoint.')
    }
    storage = {
      mode: 'gcp',
      projectId: required('GCP_PROJECT_ID'),
      bucket,
      location: process.env.GCS_LOCATION?.trim() || 'us-central1',
    }
  }
  else {
    throw new Error('STORAGE_MODE must be emulator or gcp.')
  }

  cached = {
    deploymentEnv: env,
    appRuntime: process.env.APP_RUNTIME?.trim() || env,
    allowUnrestrictedSignup: unrestricted,
    authSecret,
    authUrl,
    trustedOrigins,
    secureCookies: authUrl.startsWith('https://'),
    database,
    storage,
  }
  return cached
}

export function resetConfigForTests(): void {
  cached = null
}
