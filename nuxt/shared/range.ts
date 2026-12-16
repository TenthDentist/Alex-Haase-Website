export type ByteRange
  = { kind: 'full' }
    | { kind: 'partial', start: number, end: number }
    | { kind: 'unsatisfiable' }
    | { kind: 'invalid' }

export function parseByteRange(header: string | undefined, size: number): ByteRange {
  if (header === undefined || header.trim() === '') return { kind: 'full' }
  const value = header.trim()
  if (!value.toLowerCase().startsWith('bytes=')) return { kind: 'invalid' }
  const spec = value.slice('bytes='.length).trim()
  if (spec.includes(',')) return { kind: 'invalid' }
  const match = /^(\d*)-(\d*)$/.exec(spec)
  if (!match) return { kind: 'invalid' }
  const startText = match[1] ?? ''
  const endText = match[2] ?? ''
  if (startText === '' && endText === '') return { kind: 'invalid' }
  if (!Number.isSafeInteger(size) || size < 0) return { kind: 'invalid' }
  if (size === 0) return { kind: 'unsatisfiable' }

  if (startText === '') {
    const suffix = Number(endText)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { kind: 'invalid' }
    const length = Math.min(suffix, size)
    return { kind: 'partial', start: size - length, end: size - 1 }
  }

  const start = Number(startText)
  if (!Number.isSafeInteger(start) || start < 0) return { kind: 'invalid' }
  if (start >= size) return { kind: 'unsatisfiable' }
  if (endText === '') return { kind: 'partial', start, end: size - 1 }
  const end = Number(endText)
  if (!Number.isSafeInteger(end) || end < start) return { kind: 'invalid' }
  return { kind: 'partial', start, end: Math.min(end, size - 1) }
}
