import { describe, expect, it } from 'vitest'
import { canRead, resolveAccess, type AccessRule } from '../../shared/access'

const rules: AccessRule[] = [
  { path: '', visibility: 'private', readerIds: ['ignored'] },
  { path: 'music/', visibility: 'public', readerIds: ['alice'] },
  { path: 'music/unreleased/', visibility: 'private', readerIds: ['alice'] },
  { path: 'music/unreleased/preview.mp3', visibility: 'public', readerIds: ['alice'] },
  { path: 'music/collaboration/', visibility: 'shared', readerIds: ['alice'] },
  { path: 'music/collaboration/secret.mp3', visibility: 'shared', readerIds: ['bob'] },
]

describe('access rules', () => {
  it('uses the longest match and replaces inherited readers', () => {
    expect(resolveAccess(rules, 'music/song.mp3')).toMatchObject({ visibility: 'public', readerIds: [], matchedPath: 'music/' })
    expect(resolveAccess(rules, 'music/unreleased/master.wav')).toMatchObject({ visibility: 'private', readerIds: [], matchedPath: 'music/unreleased/' })
    expect(resolveAccess(rules, 'music/unreleased/preview.mp3')).toMatchObject({ visibility: 'public', matchedPath: 'music/unreleased/preview.mp3' })
    expect(resolveAccess(rules, 'music/collaboration/notes.txt').readerIds).toEqual(['alice'])
    expect(resolveAccess(rules, 'music/collaboration/secret.mp3').readerIds).toEqual(['bob'])
  })

  it('does not treat a directory prefix as a sibling prefix', () => {
    expect(resolveAccess(rules, 'music-backup/song.mp3').matchedPath).toBe('')
    expect(resolveAccess([{ path: 'music/', visibility: 'public', readerIds: [] }], 'music-backup/song.mp3').visibility).toBe('private')
  })

  it('defaults to private and ignores readers unless the winning rule is shared', () => {
    expect(resolveAccess([], 'notes.txt')).toMatchObject({ visibility: 'private', readerIds: [], matchedPath: null })
    const decision = resolveAccess([{ path: 'notes.txt', visibility: 'public', readerIds: ['alice'] }], 'notes.txt')
    expect(decision.readerIds).toEqual([])
    expect(canRead(decision, null, 'owner')).toBe(true)
    expect(canRead(decision, 'stranger', 'owner')).toBe(true)
  })

  it('lets the owner read and only named readers read shared files', () => {
    const decision = resolveAccess(rules, 'music/collaboration/notes.txt')
    expect(canRead(decision, 'owner', 'owner')).toBe(true)
    expect(canRead(decision, 'alice', 'owner')).toBe(true)
    expect(canRead(decision, 'bob', 'owner')).toBe(false)
    expect(canRead(decision, null, 'owner')).toBe(false)
  })
})
