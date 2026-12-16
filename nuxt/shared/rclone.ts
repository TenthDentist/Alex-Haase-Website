import { createHash } from 'node:crypto'

export interface RcloneConfigInput {
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  userPrefix: string
  region: string
}

function assertSingleLine(value: string, label: string): void {
  if (/[\r\n]/.test(value) || value.trim() === '') {
    throw new Error(`${label} is missing or contains a newline.`)
  }
}

/**
 * The `[files]` alias only shortens paths. Isolation comes from the
 * provider identity, not from this file.
 */
export function renderRcloneConfig(input: RcloneConfigInput): string {
  assertSingleLine(input.accessKeyId, 'Access key')
  assertSingleLine(input.secretAccessKey, 'Secret key')
  assertSingleLine(input.bucket, 'Bucket')
  assertSingleLine(input.userPrefix, 'User prefix')
  assertSingleLine(input.region, 'Region')
  return [
    '# The files alias is convenient only. Access is enforced by the storage identity.',
    '[gcs]',
    'type = s3',
    'provider = GCS',
    'env_auth = false',
    `access_key_id = ${input.accessKeyId}`,
    `secret_access_key = ${input.secretAccessKey}`,
    'endpoint = https://storage.googleapis.com',
    `region = ${input.region}`,
    `location_constraint = ${input.region}`,
    // Omit acl/bucket_acl so rclone does not send X-Amz-Acl, which UBLA rejects with HTTP 400.
    'no_check_bucket = true',
    '',
    '[files]',
    'type = alias',
    `remote = gcs:${input.bucket}/${input.userPrefix}`,
    '',
  ].join('\n')
}

/** Stable service-account id derived from the application user id. */
export function serviceAccountId(userId: string): string {
  const digest = createHash('sha256').update(userId).digest('hex').slice(0, 28)
  return `u${digest}`
}

export function serviceAccountEmail(projectId: string, userId: string): string {
  return `${serviceAccountId(userId)}@${projectId}.iam.gserviceaccount.com`
}
