import { useCallback, useEffect, useMemo, useState } from 'react'

import type { ThreadRow } from '../rows'
import { groupedSpawnRowsOf, toggledOverrideOf } from '../spawn-groups'

const NONE: ReadonlyMap<string, boolean> = new Map()

export const useSpawnGroups = ({
  rows,
  threadId,
}: {
  rows: readonly ThreadRow[]
  threadId: string | undefined
}) => {
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(NONE)

  useEffect(() => {
    setOverrides(NONE)
  }, [threadId])

  const grouped = useMemo(
    () => groupedSpawnRowsOf({ rows, overrideOf: (key) => overrides.get(key) }),
    [rows, overrides],
  )

  const handleToggleGroup = useCallback((args: { key: string; open: boolean }) => {
    setOverrides((current) => toggledOverrideOf({ overrides: current, ...args }))
  }, [])

  return { rows: grouped, handleToggleGroup }
}
