import {
  archiveAppendPage,
  archiveHasMoreOf,
  archiveLastCursorOf,
  archiveListRequestOf,
  type ArchiveCursor as SharedArchiveCursor,
} from '@dltech/atlas-client/session'
import type { SessionListInput } from '@dltech/atlas-protocol'

import type { ArchivedRow } from '../ui/archived-rows'
import { ARCHIVED_PAGE_LIMIT } from './session-archive-api'

export type ArchivedCursor = SharedArchiveCursor

export const nextCursorOf = (rows: readonly ArchivedRow[]): ArchivedCursor | null =>
  archiveLastCursorOf(rows) ?? null

export const archivedRequestOf = (args: {
  search: string
  projectId: string | null
  cursor: ArchivedCursor | null
  limit?: number
}): SessionListInput =>
  archiveListRequestOf({
    search: args.search,
    projectId: args.projectId,
    after: args.cursor,
    limit: args.limit ?? ARCHIVED_PAGE_LIMIT,
  })

export const hasMoreOf = (args: { count: number; limit: number }): boolean => archiveHasMoreOf(args)

export const appendedArchivedOf = (
  held: readonly ArchivedRow[],
  page: readonly ArchivedRow[],
): readonly ArchivedRow[] => archiveAppendPage({ items: held, page })

export const movedArchivedIndex = (args: {
  index: number
  count: number
  delta: number
}): number => {
  if (args.count === 0) return 0
  return Math.max(0, Math.min(args.count - 1, args.index + args.delta))
}
