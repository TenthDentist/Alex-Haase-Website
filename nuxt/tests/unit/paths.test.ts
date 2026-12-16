import { describe, expect, it } from 'vitest'
import { PathValidationError, directoryKey, objectKey, validateDirectoryPath, validateFilePath, validateRulePath } from '../../shared/paths'

describe('path validation', () => {
  it('accepts nested file and directory paths', () => {
    expect(validateFilePath('music/song.mp3')).toBe('music/song.mp3')
    expect(validateDirectoryPath('music/')).toBe('music/')
    expect(validateRulePath('')).toBe('')
  })

  it('rejects traversal, empty segments, and ambiguous names', () => {
    const rejected = [
      '../secret.txt',
      'music/../../secret.txt',
      '/etc/passwd',
      'music//song.mp3',
      'music/../song.mp3',
      '.',
      '..',
      'music/.',
      'music/song.mp3/',
      'music/song.mp3 ',
      'music/song.',
      'music\\song.mp3',
      'music/song\u0000.mp3',
      'music/song\n.mp3',
      'music/song\u202E.mp3',
      'bad<name>.txt',
      'a'.repeat(1025),
    ]
    for (const path of rejected) {
      expect(() => validateFilePath(path), path).toThrow(PathValidationError)
    }
  })

  it('keeps a once-decoded literal percent name distinct from traversal', () => {
    expect(validateFilePath('%2e%2e')).toBe('%2e%2e')
    expect(() => validateFilePath('..')).toThrow(PathValidationError)
  })

  it('builds storage keys from the user id without resolving the path', () => {
    expect(objectKey('user_1', 'music/song.mp3')).toBe('user_1/music/song.mp3')
    expect(directoryKey('user_1', 'music/')).toBe('user_1/music/')
    expect(() => objectKey('../user', 'song.mp3')).toThrow(PathValidationError)
  })
})
