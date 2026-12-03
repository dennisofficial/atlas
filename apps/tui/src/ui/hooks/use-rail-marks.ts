import type { PromptMark, RecordEvent } from '@dltech/atlas-core'
import type { RailPromptMark } from '@dltech/atlas-client/stream'
import { useMemo } from 'react'

import type { TranscriptEntry } from '../../store'
import { railMarksOf } from '../rail-marks'

export function useRailMarks(args: {
  marks?: readonly RailPromptMark[] | undefined
  prompts?: readonly PromptMark[] | undefined
  entries: readonly TranscriptEntry[]
  events?: readonly RecordEvent[] | undefined
}): readonly RailPromptMark[] {
  const { marks, prompts, entries, events } = args

  return useMemo(
    () => marks ?? railMarksOf({ prompts, entries, events }),
    [marks, prompts, entries, events],
  )
}
