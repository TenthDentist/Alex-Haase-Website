export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = error.data
    if (typeof data === 'object' && data !== null) {
      if ('statusMessage' in data && typeof data.statusMessage === 'string' && data.statusMessage) {
        return data.statusMessage
      }
      if ('message' in data && typeof data.message === 'string' && data.message) {
        return data.message
      }
    }
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}
