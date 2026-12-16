export function assertSafeTestTarget(databaseUrl: string, storageEndpoint: string): void {
  const database = new URL(databaseUrl)
  const storage = new URL(storageEndpoint)
  const databaseHost = database.hostname
  const storageHost = storage.hostname
  if (!['127.0.0.1', 'localhost', 'postgres'].includes(databaseHost)) {
    throw new Error(`Refusing to reset database host ${databaseHost}.`)
  }
  if (database.pathname !== '/alexhaase_test') {
    throw new Error('Refusing to reset a database other than alexhaase_test.')
  }
  if (storageEndpoint.includes('googleapis.com') || storageHost.endsWith('googleapis.com')) {
    throw new Error('Refusing to reset Google Cloud Storage.')
  }
  if (!['127.0.0.1', 'localhost', 'fake-gcs'].includes(storageHost)) {
    throw new Error(`Refusing to reset storage host ${storageHost}.`)
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error('Refusing to run tests with GOOGLE_APPLICATION_CREDENTIALS set.')
  }
}
