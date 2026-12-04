import { openSandboxWakeOf, type RecordEvent, type SandboxWake } from '@dltech/atlas-core'
import {
  type ContextChange,
  contextChangesOf,
  shellTailTextOf,
} from '@dltech/atlas-session-details'
import { useEffect, useMemo, useRef, useState } from 'react'

export type TDetailsFeed = {
  openWake: SandboxWake | undefined
  contextChanged: ContextChange | undefined
  turnEnds: number
  shellTails: Readonly<Record<string, string>>
}

const useTurnEndCount = (working: boolean): number => {
  const [count, setCount] = useState(0)
  const wasWorking = useRef(working)
  useEffect(() => {
    if (wasWorking.current && !working) setCount((current) => current + 1)
    wasWorking.current = working
  }, [working])
  return count
}

export const useDetailsFeed = ({
  snapshot,
  working,
}: {
  snapshot: {
    events: readonly RecordEvent[]
    foldable: readonly RecordEvent[]
    shells: Readonly<Record<string, { text: string }>>
  }
  working: boolean
}): TDetailsFeed => {
  const { events, foldable, shells } = snapshot
  const openWake = useMemo(() => openSandboxWakeOf(events), [events])
  const contextChanged = useMemo(() => contextChangesOf(foldable), [foldable])
  const shellTails = useMemo(() => shellTailTextOf(shells), [shells])
  const turnEnds = useTurnEndCount(working)
  return useMemo(
    () => ({ openWake, contextChanged, turnEnds, shellTails }),
    [openWake, contextChanged, turnEnds, shellTails],
  )
}
