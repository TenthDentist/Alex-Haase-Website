import { describe, expect, it } from 'vitest'
import { isEmailAllowlisted, usernameRejection } from '../../shared/accounts'
import { contentDisposition, contentPolicyForName } from '../../shared/mime'
import { parseByteRange } from '../../shared/range'
import { renderRcloneConfig, serviceAccountId } from '../../shared/rclone'
import { contentRange } from '../../shared/uploads'

describe('signup and usernames', () => {
  it('allowlists only the two approved addresses', () => {
    expect(isEmailAllowlisted(' Alex@Alex-Haase.com ')).toBe(true)
    expect(isEmailAllowlisted('danielellisdevelopment@gmail.com')).toBe(true)
    expect(isEmailAllowlisted('someone@example.com')).toBe(false)
  })

  it('normalizes and reserves usernames', () => {
    expect(usernameRejection('Alex')).toBeNull()
    expect(usernameRejection('ab')).not.toBeNull()
    expect(usernameRejection('files')).not.toBeNull()
    expect(usernameRejection('bad_name')).not.toBeNull()
    expect(usernameRejection('-name')).not.toBeNull()
  })
})

describe('content policy and ranges', () => {
  it('maps known media inline and forces everything else to download', () => {
    expect(contentPolicyForName('song.mp3')).toEqual({ inline: true, contentType: 'audio/mpeg' })
    expect(contentPolicyForName('clip.WAV').contentType).toBe('audio/wav')
    expect(contentPolicyForName('notes.md').contentType).toBe('text/plain; charset=utf-8')
    expect(contentPolicyForName('page.html')).toEqual({ inline: false, contentType: 'application/octet-stream' })
    expect(contentPolicyForName('image.svg').inline).toBe(false)
    expect(contentPolicyForName('app.js').inline).toBe(false)
    expect(contentPolicyForName('archive')).toEqual({ inline: false, contentType: 'application/octet-stream' })
  })

  it('encodes content disposition without letting the name break the header', () => {
    expect(contentDisposition('attachment', 'track "one".mp3')).toContain('filename="track _one_.mp3"')
    expect(contentDisposition('inline', 'café.wav')).toContain("filename*=UTF-8''caf%C3%A9.wav")
  })

  it('parses single ranges and rejects malformed or unsatisfiable ones', () => {
    expect(parseByteRange(undefined, 10)).toEqual({ kind: 'full' })
    expect(parseByteRange('bytes=0-9', 10)).toEqual({ kind: 'partial', start: 0, end: 9 })
    expect(parseByteRange('bytes=2-', 10)).toEqual({ kind: 'partial', start: 2, end: 9 })
    expect(parseByteRange('bytes=-4', 10)).toEqual({ kind: 'partial', start: 6, end: 9 })
    expect(parseByteRange('bytes=0-99', 10)).toEqual({ kind: 'partial', start: 0, end: 9 })
    expect(parseByteRange('bytes=10-11', 10)).toEqual({ kind: 'unsatisfiable' })
    expect(parseByteRange('bytes=0-1', 0)).toEqual({ kind: 'unsatisfiable' })
    expect(parseByteRange('bytes=0-1,2-3', 10)).toEqual({ kind: 'invalid' })
    expect(parseByteRange('items=0-1', 10)).toEqual({ kind: 'invalid' })
  })
})

describe('rclone config and service accounts', () => {
  it('renders a private GCS config and rejects injected newlines', () => {
    const config = renderRcloneConfig({
      accessKeyId: 'GOOG1',
      secretAccessKey: 'secret',
      bucket: 'user-files',
      userPrefix: 'user-1',
      region: 'us-central1',
    })
    expect(config).toContain('provider = GCS')
    expect(config).toContain('no_check_bucket = true')
    expect(config).toContain('remote = gcs:user-files/user-1')
    expect(config).toContain('endpoint = https://storage.googleapis.com')
    expect(config).not.toMatch(/^(?:bucket_)?acl\s*=/m)
    expect(() => renderRcloneConfig({
      accessKeyId: 'GOOG1\nacl = public-read',
      secretAccessKey: 'secret',
      bucket: 'user-files',
      userPrefix: 'user-1',
      region: 'us-central1',
    })).toThrow(/newline/)
  })

  it('derives a stable service account id inside the provider limits', () => {
    const id = serviceAccountId('user-123')
    expect(id).toHaveLength(29)
    expect(id).toMatch(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/)
    expect(serviceAccountId('user-123')).toBe(id)
    expect(serviceAccountId('user-456')).not.toBe(id)
  })

  it('builds resumable content ranges on 256 KiB boundaries', () => {
    expect(contentRange(0, 262143, 307200)).toBe('bytes 0-262143/307200')
  })
})
