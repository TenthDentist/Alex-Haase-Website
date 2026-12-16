export interface ContentPolicy {
  inline: boolean
  contentType: string
}

const INLINE_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  wave: 'audio/wav',
  flac: 'audio/flac',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  mid: 'audio/midi',
  midi: 'audio/midi',
  mp4: 'video/mp4',
  webm: 'video/webm',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  csv: 'text/plain; charset=utf-8',
}

export function contentPolicyForName(filename: string): ContentPolicy {
  const base = filename.split('/').pop() ?? filename
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) {
    return { inline: false, contentType: 'application/octet-stream' }
  }
  const extension = base.slice(dot + 1).toLowerCase()
  const contentType = INLINE_TYPES[extension]
  if (!contentType) {
    return { inline: false, contentType: 'application/octet-stream' }
  }
  return { inline: true, contentType }
}

export function contentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const base = filename.split('/').pop() ?? filename
  const ascii = base.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')
  const encoded = encodeURIComponent(base).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

export const FILE_RESPONSE_CSP = 'sandbox; default-src \'none\''
