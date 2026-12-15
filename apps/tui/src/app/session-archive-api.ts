import type { ApiClient } from '@dltech/atlas-api-router'
import type { SessionListInput, SessionSummary } from '@dltech/atlas-protocol'

export const ARCHIVED_PAGE_LIMIT = 20

export type ArchivedRequest = SessionListInput

export type SessionArchiveApi = {
  searchArchived(input: ArchivedRequest): Promise<readonly SessionSummary[]>
  sessionById(sessionId: string): Promise<SessionSummary | null>
  restore(sessionId: string): Promise<void>
}

export const sessionArchiveApiOf = (args: {
  api: ApiClient
  guarded: <T>(run: () => Promise<T>) => Promise<T>
}): SessionArchiveApi => ({
  searchArchived: async (input) => {
    const reply = await args.guarded(() => args.api.sessions.list.query(input))
    return reply.sessions
  },
  sessionById: async (sessionId) => {
    const reply = await args.guarded(() => args.api.sessions.list.query({ sessionId }))
    return reply.sessions[0] ?? null
  },
  restore: async (sessionId) => {
    await args.guarded(() => args.api.sessions.archive.mutate({ sessionId, archived: false }))
  },
})
