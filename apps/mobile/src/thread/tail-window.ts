import type { ThreadRow } from './rows'

export const TAIL_WINDOW_ROWS = 16

export const TAIL_WINDOW_STEP = 16

export type TWindowAnchor = { threadId: string | undefined; rowId: string | undefined }

export const emptyAnchorOf = (threadId: string | undefined): TWindowAnchor => ({
  threadId,
  rowId: undefined,
})

export const resolveAnchor = ({
  anchor,
  threadId,
  rows,
  size,
}: {
  anchor: TWindowAnchor
  threadId: string | undefined
  rows: readonly ThreadRow[]
  size: number
}): TWindowAnchor => {
  const sameThread = anchor.threadId === threadId
  if (rows.length === 0)
    return sameThread && anchor.rowId === undefined ? anchor : emptyAnchorOf(threadId)
  if (sameThread && anchor.rowId !== undefined && rows.some((row) => row.id === anchor.rowId)) {
    return anchor
  }
  return { threadId, rowId: rows[Math.max(0, rows.length - size)]?.id }
}

export const startIndexOf = ({
  anchor,
  rows,
}: {
  anchor: TWindowAnchor
  rows: readonly ThreadRow[]
}): number => {
  if (anchor.rowId === undefined) return 0
  return Math.max(
    0,
    rows.findIndex((row) => row.id === anchor.rowId),
  )
}

export const earlierAnchorOf = ({
  anchor,
  rows,
  step,
}: {
  anchor: TWindowAnchor
  rows: readonly ThreadRow[]
  step: number
}): TWindowAnchor => {
  const start = startIndexOf({ anchor, rows })
  if (start === 0) return anchor
  return { threadId: anchor.threadId, rowId: rows[Math.max(0, start - step)]?.id }
}

export const revealPrependedAnchor = ({
  anchor,
  rows,
  firstRowIdBefore,
  step,
}: {
  anchor: TWindowAnchor
  rows: readonly ThreadRow[]
  firstRowIdBefore: string | undefined
  step: number
}): TWindowAnchor =>
  rows[0]?.id === firstRowIdBefore ? anchor : earlierAnchorOf({ anchor, rows, step })
