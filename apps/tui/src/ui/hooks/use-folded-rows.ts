import { useMemo } from 'react'

import type { RecordEvent } from '@dltech/atlas-core'
import { turnAnswerIdsOf } from '@dltech/atlas-client/transcript'

import { backgroundFoldRowsOf } from '../components/blocks/background-fold'
import type { SpawnDisplayEntry } from '../components/blocks/spawn-entries'
import type { TranscriptRow } from '../components/transcript-entries'

export function useFoldedRows(args: {
  displays: readonly SpawnDisplayEntry[]
  running: boolean
  opened: ReadonlySet<string>
  events?: readonly RecordEvent[] | undefined
}): readonly TranscriptRow[] {
  const { displays, running, opened, events } = args
  const answerIds = useMemo(() => turnAnswerIdsOf(events ?? []), [events])
  return useMemo(
    () =>
      backgroundFoldRowsOf({
        rows: displays,
        running,
        answerIds,
        openFolds: opened,
      }),
    [displays, running, answerIds, opened],
  )
}
