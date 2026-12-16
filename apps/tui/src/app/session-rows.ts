import { EExecutionLocation } from '@dltech/atlas-core'
import type { StreamSessionRow } from '@dltech/atlas-protocol'

import type { ThreadRow } from '../ui/threads-model'

const labelOf = (row: StreamSessionRow): { label: string; titled: boolean } => {
  const title = row.title?.trim() ?? ''
  return title === '' ? { label: row.sessionId, titled: false } : { label: title, titled: true }
}

export const sessionRowOf = (args: {
  row: StreamSessionRow
  activeSessionId: string | null
}): ThreadRow => ({
  threadId: args.row.sessionId,
  ...labelOf(args.row),
  updatedAt: args.row.updatedAt,
  active: args.row.sessionId === args.activeSessionId,
  location: EExecutionLocation.Cloud,
})

export const isListedSessionRow = (row: StreamSessionRow): boolean =>
  row.archivedAt === null && (row.spawnedBy === null || row.spawnedBy === undefined)

export const sessionRowsOf = (args: {
  rows: readonly StreamSessionRow[]
  now: number
  activeSessionId: string | null
}): readonly ThreadRow[] =>
  args.rows
    .filter(isListedSessionRow)
    .map((row) => sessionRowOf({ row, activeSessionId: args.activeSessionId }))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
