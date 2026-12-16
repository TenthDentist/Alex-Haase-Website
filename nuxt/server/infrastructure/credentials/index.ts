import { loadConfig } from '../config'
import { createEmulatorCredentialProvider } from './emulator'
import { createGcsCredentialProvider } from './gcs'
import type { CredentialProvider } from './types'

let cached: CredentialProvider | null = null

export function getCredentialProvider(): CredentialProvider {
  if (cached) return cached
  const config = loadConfig()
  cached = config.storage.mode === 'emulator'
    ? createEmulatorCredentialProvider()
    : createGcsCredentialProvider(config)
  return cached
}
