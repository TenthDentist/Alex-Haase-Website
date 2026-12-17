import { describe, expect, it } from 'vitest'
import {
  encodePathSegments,
  escapeHtml,
  renderDirectoryIndexHtml,
  userFileHref,
  type DirectoryIndexPageData,
} from '../../server/services/directory-index'

describe('escapeHtml', () => {
  it('escapes markup and quotes', () => {
    expect(escapeHtml('<script>"alert"&\'</script>')).toBe(
      '&lt;script&gt;&quot;alert&quot;&amp;&#39;&lt;/script&gt;',
    )
  })
})

describe('encodePathSegments', () => {
  it('encodes segments while preserving slashes', () => {
    expect(encodePathSegments('')).toBe('')
    expect(encodePathSegments('music/')).toBe('music/')
    expect(encodePathSegments('my file/song.mp3')).toBe('my%20file/song.mp3')
    expect(encodePathSegments('café/résumé.txt')).toBe(
      `${encodeURIComponent('café')}/${encodeURIComponent('résumé.txt')}`,
    )
    expect(encodePathSegments('a b/')).toBe('a%20b/')
  })
})

describe('userFileHref', () => {
  it('builds user URLs for root and nested paths', () => {
    expect(userFileHref('alex', '')).toBe('/u/alex/')
    expect(userFileHref('alex', 'tests/')).toBe('/u/alex/tests/')
    expect(userFileHref('alex haase', 'my file.txt')).toBe('/u/alex%20haase/my%20file.txt')
  })
})

describe('renderDirectoryIndexHtml', () => {
  const base: DirectoryIndexPageData = {
    username: 'owner',
    dirPath: 'tests/sub/',
    title: 'tests/sub/',
    breadcrumbs: [
      { label: 'owner', href: '/u/owner/', readable: false, current: false },
      { label: 'tests', href: '/u/owner/tests/', readable: true, current: false },
      { label: 'sub', href: '/u/owner/tests/sub/', readable: true, current: true },
    ],
    entries: [
      { kind: 'file', name: '<evil>.txt', href: '/u/owner/tests/%3Cevil%3E.txt', size: 4, updatedAt: null },
    ],
    parentHref: null,
    nextPageToken: null,
  }

  it('escapes entry names and omits unreadable crumb links', () => {
    const html = renderDirectoryIndexHtml(base)
    expect(html).toContain('&lt;evil&gt;.txt')
    expect(html).not.toContain('<a href="/u/owner/">owner</a>')
    expect(html).toContain('<a href="/u/owner/tests/">tests</a>')
    expect(html).toContain('<span aria-current="page">sub</span>')
  })

  it('renders parent row only when parentHref is set', () => {
    expect(renderDirectoryIndexHtml(base)).not.toContain('../')
    const withParent = renderDirectoryIndexHtml({ ...base, parentHref: '/u/owner/' })
    expect(withParent).toContain('<a href="/u/owner/">../</a>')
  })

  it('renders next page link only with a URL-encoded token', () => {
    expect(renderDirectoryIndexHtml(base)).not.toContain('Next page')
    const paged = renderDirectoryIndexHtml({ ...base, nextPageToken: 'tok+en="1"' })
    expect(paged).toContain('Next page')
    expect(paged).toContain('pageToken=tok%2Ben%3D%221%22')
  })

  it('renders empty state without table', () => {
    const html = renderDirectoryIndexHtml({
      ...base,
      entries: [],
      breadcrumbs: [{ label: 'owner', href: '/u/owner/', readable: true, current: true }],
      title: 'owner/',
      dirPath: '',
    })
    expect(html).toContain('This folder is empty')
    expect(html).not.toContain('<table>')
  })
})