export const VISIBILITIES = ['private', 'public', 'shared'] as const
export type Visibility = (typeof VISIBILITIES)[number]

export interface AccessRule {
  path: string
  visibility: Visibility
  readerIds: readonly string[]
}

export interface AccessDecision {
  visibility: Visibility
  readerIds: readonly string[]
  matchedPath: string | null
}

export function ruleMatches(rulePath: string, objectPath: string): boolean {
  if (rulePath === '') return true
  if (rulePath.endsWith('/')) return objectPath.startsWith(rulePath)
  return objectPath === rulePath
}

/** Longest matching path wins and fully replaces inherited visibility and readers. */
export function resolveAccess(rules: readonly AccessRule[], objectPath: string): AccessDecision {
  let winner: AccessRule | null = null
  for (const rule of rules) {
    if (!ruleMatches(rule.path, objectPath)) continue
    if (!winner || rule.path.length > winner.path.length) winner = rule
  }
  if (!winner) {
    return { visibility: 'private', readerIds: [], matchedPath: null }
  }
  if (winner.visibility !== 'shared') {
    return { visibility: winner.visibility, readerIds: [], matchedPath: winner.path }
  }
  return {
    visibility: 'shared',
    readerIds: [...winner.readerIds],
    matchedPath: winner.path,
  }
}

export function canRead(
  decision: AccessDecision,
  actorId: string | null,
  ownerId: string,
): boolean {
  if (actorId === ownerId) return true
  if (decision.visibility === 'public') return true
  if (decision.visibility === 'shared' && actorId !== null && decision.readerIds.includes(actorId)) {
    return true
  }
  return false
}
