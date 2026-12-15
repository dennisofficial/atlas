import type { SessionSummary } from '@dltech/atlas-protocol'
import {
  archiveAppendPage,
  archiveListRequestOf,
  archiveNextCursorOf,
  type ArchiveListRequest,
  type ArchiveCursor as SharedArchiveCursor,
} from '@dltech/atlas-client/session'

export const ARCHIVE_PAGE_SIZE = 30
export const ARCHIVE_SEARCH_DEBOUNCE_MS = 250

export const ARCHIVE_EMPTY = 'No archived sessions yet.'
export const ARCHIVE_NO_MATCH = 'No archived sessions match.'
export const ARCHIVE_FAILED = 'Archived sessions could not be loaded.'
export const ARCHIVE_SEARCH_PLACEHOLDER = 'Search archived'

export type ArchiveCursor = SharedArchiveCursor

export type ArchiveListInput = ArchiveListRequest

export const archiveListInputOf = ({
  projectId,
  search,
  after,
  limit = ARCHIVE_PAGE_SIZE,
}: {
  projectId: string | null | undefined
  search: string
  after?: ArchiveCursor | undefined
  limit?: number
}): ArchiveListInput => archiveListRequestOf({ projectId, search, after, limit })

export const nextArchiveCursorOf = ({
  page,
  limit,
}: {
  page: readonly SessionSummary[]
  limit: number
}): ArchiveCursor | undefined => archiveNextCursorOf({ page, limit })

export const appendArchivePage = ({
  sessions,
  page,
}: {
  sessions: readonly SessionSummary[]
  page: readonly SessionSummary[]
}): readonly SessionSummary[] => archiveAppendPage({ items: sessions, page })

export const withoutArchiveSession = ({
  sessions,
  sessionId,
}: {
  sessions: readonly SessionSummary[]
  sessionId: string
}): readonly SessionSummary[] => sessions.filter((session) => session.sessionId !== sessionId)

export const archiveStatusOf = ({
  loaded,
  failed,
  searching,
  count,
}: {
  loaded: boolean
  failed: boolean
  searching: boolean
  count: number
}): string | null => {
  if (failed) return ARCHIVE_FAILED
  if (!loaded) return null
  if (count > 0) return null
  return searching ? ARCHIVE_NO_MATCH : ARCHIVE_EMPTY
}
