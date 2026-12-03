import { useCallback, useMemo, useState } from 'react'

import type { ThreadRow } from '../rows'
import {
  earlierAnchorOf,
  emptyAnchorOf,
  resolveAnchor,
  revealPrependedAnchor,
  startIndexOf,
  TAIL_WINDOW_ROWS,
  TAIL_WINDOW_STEP,
} from '../tail-window'

type PendingReveal = { firstRowIdBefore: string | undefined }

export const useTailWindow = ({
  rows,
  threadId,
}: {
  rows: readonly ThreadRow[]
  threadId: string | undefined
}) => {
  const [anchor, setAnchor] = useState(() => emptyAnchorOf(threadId))
  const [pending, setPending] = useState<PendingReveal | null>(null)
  const resolved = resolveAnchor({ anchor, threadId, rows, size: TAIL_WINDOW_ROWS })
  const prepended = pending !== null && rows[0]?.id !== pending.firstRowIdBefore
  const next =
    pending === null || !prepended
      ? resolved
      : revealPrependedAnchor({
          anchor: resolved,
          rows,
          firstRowIdBefore: pending.firstRowIdBefore,
          step: TAIL_WINDOW_STEP,
        })
  if (prepended) setPending(null)
  if (next !== anchor) setAnchor(next)
  const start = startIndexOf({ anchor: next, rows })
  const visible = useMemo(() => (start === 0 ? rows : rows.slice(start)), [rows, start])
  const showEarlier = useCallback(
    () =>
      setAnchor((current) => earlierAnchorOf({ anchor: current, rows, step: TAIL_WINDOW_STEP })),
    [rows],
  )
  const revealPrepended = useCallback(
    (firstRowIdBefore: string | undefined) => setPending({ firstRowIdBefore }),
    [],
  )
  const revealRow = useCallback((rowId: string) => setAnchor({ threadId, rowId }), [threadId])
  return { rows: visible, hasEarlier: start > 0, showEarlier, revealPrepended, revealRow }
}
