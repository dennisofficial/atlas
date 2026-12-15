import type { SessionSummary } from '@dltech/atlas-protocol'

const EXCERPT_CELLS = 96

export type ArchivedRow = {
  sessionId: string
  label: string
  titled: boolean
  excerpt: string | null
  projectId: string | null
  createdAt: string
  updatedAt: string
  sandboxRemoved: boolean
}

const excerptOf = (excerpt: string | undefined): string | null => {
  const flat = (excerpt ?? '').replace(/\s+/g, ' ').trim()
  if (flat === '') return null
  return flat.length <= EXCERPT_CELLS ? flat : `${flat.slice(0, EXCERPT_CELLS - 1)}…`
}

export const archivedRowsOf = (sessions: readonly SessionSummary[]): readonly ArchivedRow[] =>
  sessions.map((session) => {
    const title = session.title?.trim() ?? ''
    return {
      sessionId: session.sessionId,
      label: title === '' ? session.sessionId : title,
      titled: title !== '',
      excerpt: excerptOf(session.excerpt),
      projectId: session.projectId,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      sandboxRemoved: session.sandboxRemoved === true,
    }
  })
