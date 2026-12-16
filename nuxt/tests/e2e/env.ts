process.env.DEPLOYMENT_ENV = 'test'
process.env.ALLOW_UNRESTRICTED_SIGNUP = 'true'
process.env.BETTER_AUTH_SECRET = 'local-development-secret-not-for-production-use'
process.env.BETTER_AUTH_URL = 'http://127.0.0.1:3001'
process.env.BETTER_AUTH_TRUSTED_ORIGINS = 'http://127.0.0.1:3001'
process.env.STORAGE_MODE = 'emulator'
process.env.STORAGE_API_ENDPOINT = 'http://127.0.0.1:4444'
process.env.STORAGE_PUBLIC_ENDPOINT = 'http://127.0.0.1:4444'
process.env.STORAGE_BUCKET = 'user-files'
process.env.GCP_PROJECT_ID = 'local-project'
process.env.GCS_LOCATION = 'us-central1'
process.env.DATABASE_URL = 'postgresql://alexhaase:alexhaase@127.0.0.1:5433/alexhaase_test'
process.env.DB_CONNECTION_MODE = 'tcp'
process.env.APP_RUNTIME = 'production'
delete process.env.GOOGLE_APPLICATION_CREDENTIALS
delete process.env.STORAGE_EMULATOR_HOST

export const appOrigin = 'http://127.0.0.1:3001'
export const migrateDatabaseUrl = 'postgresql://alexhaase:alexhaase@postgres:5432/alexhaase_migrate'
