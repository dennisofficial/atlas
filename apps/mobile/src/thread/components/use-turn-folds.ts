import { useCallback, useEffect, useMemo, useState } from 'react'

import type { ThreadRow } from '../rows'
import { foldedRowsOf } from '../turn-folds'

const NONE: ReadonlySet<string> = new Set()

export const useTurnFolds = ({
  rows,
  running,
  threadId,
  answerIds,
}: {
  rows: readonly ThreadRow[]
  running: boolean
  threadId: string | undefined
  answerIds: ReadonlySet<string> | undefined
}) => {
  const [openFolds, setOpenFolds] = useState<ReadonlySet<string>>(NONE)

  useEffect(() => {
    setOpenFolds(NONE)
  }, [threadId])

  const folded = useMemo(
    () => foldedRowsOf({ rows, running, openFolds, answerIds }),
    [rows, running, openFolds, answerIds],
  )

  const handleToggleFold = useCallback((id: string) => {
    setOpenFolds((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  const handleOpenFold = useCallback((id: string) => {
    setOpenFolds((current) => (current.has(id) ? current : new Set(current).add(id)))
  }, [])

  return { rows: folded, handleToggleFold, handleOpenFold }
}
