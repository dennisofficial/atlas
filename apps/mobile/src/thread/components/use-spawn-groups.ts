import { useCallback, useEffect, useMemo, useState } from 'react'

import type { ThreadRow } from '../rows'
import { groupedSpawnRowsOf } from '../spawn-groups'

const NONE: ReadonlySet<string> = new Set()

export const useSpawnGroups = ({
  rows,
  threadId,
}: {
  rows: readonly ThreadRow[]
  threadId: string | undefined
}) => {
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(NONE)

  useEffect(() => {
    setOpenKeys(NONE)
  }, [threadId])

  const grouped = useMemo(
    () => groupedSpawnRowsOf({ rows, isOpen: (key) => openKeys.has(key) }),
    [rows, openKeys],
  )

  const handleToggleGroup = useCallback((args: { key: string; running: boolean }) => {
    if (args.running) return
    setOpenKeys((current) => {
      const next = new Set(current)
      if (!next.delete(args.key)) next.add(args.key)
      return next
    })
  }, [])

  return { rows: grouped, handleToggleGroup }
}
