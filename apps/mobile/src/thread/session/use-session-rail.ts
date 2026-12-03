import type { RailPromptMark, SessionSnapshot } from '@dltech/atlas-client/stream'
import { useCallback, useMemo } from 'react'

import { railMarksOf } from '../components/transcript-rail-model'
import type { ThreadRow } from '../rows'

export type SessionRail = {
  marks: readonly RailPromptMark[]
  revealMark: (mark: RailPromptMark) => Promise<void>
}

export const useSessionRail = (args: {
  snapshot: SessionSnapshot
  rows: readonly ThreadRow[]
  loadThrough: (seq: number) => Promise<number>
}): SessionRail => {
  const { snapshot, rows, loadThrough } = args
  const marks = useMemo(
    () => railMarksOf({ prompts: snapshot.prompts, events: snapshot.events, rows }),
    [snapshot.prompts, snapshot.events, rows],
  )
  const revealMark = useCallback(
    async (mark: RailPromptMark) => {
      await loadThrough(mark.seq)
    },
    [loadThrough],
  )
  return { marks, revealMark }
}
