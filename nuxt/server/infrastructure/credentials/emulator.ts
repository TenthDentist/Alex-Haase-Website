import type { CredentialProvider } from './types'

const REASON = 'fake-gcs-server 1.56.1 does not implement service accounts, managed folders, or HMAC keys. Credential issuance is unavailable in the emulator.'

function unavailable(): never {
  const error = new Error(REASON)
  error.name = 'CredentialsUnavailableError'
  throw error
}

export function createEmulatorCredentialProvider(): CredentialProvider {
  return {
    available: false,
    reason: REASON,
    async ensureUserStorage() {
      return { externalIdentity: 'emulator', metadata: {} }
    },
    async issue() {
      unavailable()
    },
    async revoke() {
      unavailable()
    },
  }
}

export function isCredentialsUnavailable(error: unknown): error is Error {
  return error instanceof Error && error.name === 'CredentialsUnavailableError'
}
