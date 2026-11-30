export type RecordClaim = {
  path: string
  checkpointAtSeq: number
  suffixEvents: number
  windowEvents: number
  events: number
  pages: number
  readMs: number
  decodeMs: number
  rebuildMs: number
  headMs: number
  foldMs: number
  blobMs: number
}

const MARKER = 'claimed the record'

export const claimsOf = (lines: readonly string[]): RecordClaim[] =>
  lines.flatMap((line) => {
    if (!line.includes(MARKER)) return []
    try {
      const entry = JSON.parse(line.trim()) as { message?: string; data?: RecordClaim }
      return entry.message === MARKER && entry.data !== undefined ? [entry.data] : []
    } catch {
      return []
    }
  })

const TAKEOVER = 'reached its first step'

export const takeoversOf = (lines: readonly string[]): Record<string, unknown>[] =>
  lines.flatMap((line) => {
    if (!line.includes(TAKEOVER)) return []
    try {
      const entry = JSON.parse(line.trim()) as { data?: Record<string, unknown> }
      return entry.data === undefined ? [] : [entry.data]
    } catch {
      return []
    }
  })
