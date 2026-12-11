import { useCallback, useEffect, useMemo, useState } from 'react'

import type { SpawnItem } from '@dltech/atlas-client/transcript'

import type { ThreadRow } from '../rows'
import { dockRowsOf, groupedSpawnRowsOf, toggledOverrideOf } from '../spawn-groups'

const NONE: ReadonlyMap<string, boolean> = new Map()

export const useSpawnGroups = ({
  rows,
  docked,
  threadId,
}: {
  rows: readonly ThreadRow[]
  docked: readonly SpawnItem[]
  threadId: string | undefined
}) => {
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(NONE)

  useEffect(() => {
    setOverrides(NONE)
  }, [threadId])

  const grouped = useMemo(() => {
    const overrideOf = (key: string) => overrides.get(key)
    return [...groupedSpawnRowsOf({ rows, overrideOf }), ...dockRowsOf({ docked, overrideOf })]
  }, [rows, docked, overrides])

  const handleToggleGroup = useCallback((args: { key: string; open: boolean }) => {
    setOverrides((current) => toggledOverrideOf({ overrides: current, ...args }))
  }, [])

  return { rows: grouped, handleToggleGroup }
}
