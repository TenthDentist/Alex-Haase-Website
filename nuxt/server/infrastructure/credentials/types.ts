export interface IssuedCredential {
  externalId: string
  accessKeyId: string
  secret: string
  metadata: Record<string, string>
}

export interface StoragePrincipalRecord {
  externalIdentity: string
  metadata: Record<string, string>
}

export interface CredentialProvider {
  readonly available: boolean
  readonly reason: string
  ensureUserStorage(userId: string): Promise<StoragePrincipalRecord>
  issue(userId: string, principal: StoragePrincipalRecord): Promise<IssuedCredential>
  revoke(externalId: string): Promise<void>
}
