import { EEntryKind } from '@dltech/atlas-client/transcript'
import { resumableOf, type ResumePoint } from '@dltech/atlas-core'

import { ERowKind, type ThreadRow } from './rows'

export type RowResume = {
  rowId: string | null
  pending: boolean
  onResume: () => void
}

export const isStoppedRow = (row: ThreadRow): boolean => {
  if (row.kind === ERowKind.Message) return row.stopped === true
  if (row.kind !== ERowKind.Work) return false
  return row.items.some((item) => item.kind === EEntryKind.ModelThought && item.stopped)
}

export const resumeRowIdOf = (args: {
  rows: readonly ThreadRow[]
  point: ResumePoint
}): string | null => {
  if (!resumableOf(args.point)) return null
  return args.rows.findLast(isStoppedRow)?.id ?? null
}
