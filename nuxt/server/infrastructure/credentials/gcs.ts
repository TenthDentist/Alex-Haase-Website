import { Storage } from '@google-cloud/storage'
import { StorageControlClient } from '@google-cloud/storage-control'
import { GoogleAuth } from 'google-auth-library'
import type { AppConfig } from '../config'
import { serviceAccountEmail, serviceAccountId } from '../../../shared/rclone'
import type { CredentialProvider, IssuedCredential, StoragePrincipalRecord } from './types'

interface GcpStorageConfig {
  mode: 'gcp'
  projectId: string
  bucket: string
  location: string
}

function statusOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null
  const code = error.code
  if (code === 404 || code === '404') return 404
  if (code === 6 || code === 409) return 409
  if (typeof code === 'number') return code
  return null
}

function serviceAccountRecord(value: unknown): { email: string, uniqueId: string } {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Service account response was not an object.')
  }
  const email = 'email' in value && typeof value.email === 'string' ? value.email : ''
  const uniqueId = 'uniqueId' in value && typeof value.uniqueId === 'string' ? value.uniqueId : ''
  if (!email) throw new Error('Service account response did not include an email.')
  return { email, uniqueId }
}

function bindingMembers(policy: { bindings?: Array<{ role?: string | null, members?: string[] | null }> } | null | undefined, role: string): string[] {
  const binding = policy?.bindings?.find(item => item.role === role)
  return binding?.members?.filter((member): member is string => typeof member === 'string') ?? []
}

export function createGcsCredentialProvider(config: AppConfig): CredentialProvider {
  if (config.storage.mode !== 'gcp') {
    throw new Error('The Cloud Storage credential provider requires STORAGE_MODE=gcp.')
  }
  const storageConfig: GcpStorageConfig = config.storage
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] })
  const objects = new Storage({ projectId: storageConfig.projectId })
  const control = new StorageControlClient()

  async function authorizedFetch(url: string, init: RequestInit): Promise<Response> {
    const client = await auth.getClient()
    const token = await client.getAccessToken()
    if (!token.token) throw new Error('Application credentials did not produce an access token.')
    const headers = new Headers(init.headers)
    headers.set('authorization', `Bearer ${token.token}`)
    if (init.body) headers.set('content-type', 'application/json')
    return fetch(url, { ...init, headers })
  }

  async function getServiceAccount(email: string): Promise<{ email: string, uniqueId: string }> {
    const response = await authorizedFetch(
      `https://iam.googleapis.com/v1/projects/${storageConfig.projectId}/serviceAccounts/${encodeURIComponent(email)}`,
      { method: 'GET' },
    )
    if (!response.ok) throw new Error(`Service account lookup failed (${response.status}).`)
    return serviceAccountRecord(await response.json())
  }

  async function ensureServiceAccount(userId: string): Promise<{ email: string, uniqueId: string }> {
    const accountId = serviceAccountId(userId)
    const email = serviceAccountEmail(storageConfig.projectId, userId)
    const response = await authorizedFetch(
      `https://iam.googleapis.com/v1/projects/${storageConfig.projectId}/serviceAccounts`,
      {
        method: 'POST',
        body: JSON.stringify({
          accountId,
          serviceAccount: {
            displayName: `Files ${accountId}`,
            description: 'Application-managed identity for one user file prefix',
          },
        }),
      },
    )
    if (response.status === 409) return getServiceAccount(email)
    if (!response.ok) throw new Error(`Service account creation failed (${response.status}).`)
    return serviceAccountRecord(await response.json())
  }

  async function ensureManagedFolder(userId: string): Promise<string> {
    const parent = control.bucketPath('_', storageConfig.bucket)
    const managedFolderId = `${userId}/`
    try {
      await control.createManagedFolder({
        parent,
        managedFolderId,
        managedFolder: {},
      })
    }
    catch (error) {
      if (statusOf(error) !== 409) throw error
    }
    return control.managedFolderPath('_', storageConfig.bucket, managedFolderId)
  }

  async function grantFolderAccess(resource: string, email: string): Promise<void> {
    const member = `serviceAccount:${email}`
    const role = 'roles/storage.objectUser'
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const [policy] = await control.getIamPolicy({ resource })
      const bindings = [...(policy.bindings ?? [])]
      const existing = bindings.find(binding => binding.role === role)
      const members = new Set(bindingMembers({ bindings }, role))
      if (members.has(member)) return
      if (existing) existing.members = [...members, member]
      else bindings.push({ role, members: [member] })
      try {
        await control.setIamPolicy({
          resource,
          updateMask: { paths: ['bindings'] },
          policy: { ...policy, bindings },
        })
        return
      }
      catch (error) {
        const status = statusOf(error)
        // Retry etag conflicts (409) and brief propagation lag for a brand-new service account (gRPC 3 / HTTP 400).
        if (attempt === 4 || (status !== 409 && status !== 400 && status !== 3)) throw error
        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)))
      }
    }
  }

  return {
    available: true,
    reason: '',
    async ensureUserStorage(userId): Promise<StoragePrincipalRecord> {
      const account = await ensureServiceAccount(userId)
      const folder = await ensureManagedFolder(userId)
      await grantFolderAccess(folder, account.email)
      return {
        externalIdentity: account.email,
        metadata: {
          uniqueId: account.uniqueId,
          managedFolder: folder,
          bucket: storageConfig.bucket,
        },
      }
    },
    async issue(userId, principal): Promise<IssuedCredential> {
      const email = principal.externalIdentity || serviceAccountEmail(storageConfig.projectId, userId)
      let lastError: unknown
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          const [key, secret] = await objects.createHmacKey(email, { projectId: storageConfig.projectId })
          const accessId = key.metadata.accessId
          if (!accessId || !secret) throw new Error('HMAC creation did not return a key pair.')
          return {
            externalId: accessId,
            accessKeyId: accessId,
            secret,
            metadata: { serviceAccount: email },
          }
        }
        catch (error) {
          lastError = error
          await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)))
        }
      }
      throw lastError instanceof Error ? lastError : new Error('HMAC creation failed.')
    },
    async revoke(externalId) {
      const key = objects.hmacKey(externalId, { projectId: storageConfig.projectId })
      try {
        await key.setMetadata({ state: 'INACTIVE' })
      }
      catch (error) {
        if (statusOf(error) === 404) return
        throw error
      }
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          await key.delete()
          return
        }
        catch (error) {
          const status = statusOf(error)
          if (status === 404) return
          if (status !== 400 && status !== 412) throw error
          if (attempt === 3) throw error
          await new Promise(resolve => setTimeout(resolve, 500 * attempt))
        }
      }
    },
  }
}
