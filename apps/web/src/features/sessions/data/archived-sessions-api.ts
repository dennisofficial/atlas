import type { QueryClient } from '@tanstack/react-query'

import {
  archiveListRequestOf,
  archiveNextCursorOf,
  type ArchiveCursor as SharedArchiveCursor,
} from '@dltech/atlas-client/session'
import type { SessionSummary } from '@dltech/atlas-protocol'

import { api, cloudCall } from '@/lib/api-client'
import { ARCHIVED_SESSIONS_KEY, SESSIONS_KEY, SESSION_SUMMARY_KEY } from '@/lib/cloud-keys'

import { archiveSession } from './sessions-api'

export const ARCHIVED_PAGE_SIZE = 25
export const ARCHIVED_SEARCH_LIMIT = 50

export interface ArchivedPage {
  sessions: readonly SessionSummary[]
}

export type ArchivedCursor = SharedArchiveCursor

export const listArchivedSessions = async (args: {
  projectId?: string | undefined
  search?: string | undefined
  after?: ArchivedCursor | undefined
  limit?: number | undefined
}): Promise<ArchivedPage> => {
  const output = await cloudCall(
    api.sessions.list.query(
      archiveListRequestOf({
        projectId: args.projectId,
        search: args.search,
        after: args.after,
        limit: args.limit ?? ARCHIVED_PAGE_SIZE,
      }),
    ),
  )
  return { sessions: output.sessions }
}

export const fetchSessionSummary = async (sessionId: string): Promise<SessionSummary | null> =>
  (await cloudCall(api.sessions.list.query({ sessionId }))).sessions[0] ?? null

export const archivedCursorOf = (page: ArchivedPage, limit: number): ArchivedCursor | undefined =>
  archiveNextCursorOf({ page: page.sessions, limit })

export const invalidateArchivedQueries = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: [SESSIONS_KEY] })
  void queryClient.invalidateQueries({ queryKey: [ARCHIVED_SESSIONS_KEY] })
  void queryClient.invalidateQueries({ queryKey: [SESSION_SUMMARY_KEY] })
}

export const restoreSession = (sessionId: string): Promise<unknown> =>
  archiveSession({ sessionId, archived: false })
