import {
  EMPTY_PROMPT_FOLD,
  PROMPT_EVENT_TYPES,
  stepPromptMarks,
  type PromptMarkFold,
  type RecordEvent,
} from '@dltech/atlas-core'
import type { z } from 'zod'

import type { ControlTx, ThreadRow } from './port'
import { readEventsIn } from './read-events'

export const PROMPTS_PAGE = 500

export type PromptMarksRead = {
  fold: PromptMarkFold
  throughSeq: number
}

const eventsIn = async (args: {
  tx: ControlTx
  row: ThreadRow
  afterSeq: number
  eventSchema?: z.ZodType<RecordEvent> | undefined
}): Promise<RecordEvent[]> => {
  const events: RecordEvent[] = []
  let afterSeq = args.afterSeq
  for (;;) {
    const page = await readEventsIn({
      tx: args.tx,
      row: args.row,
      afterSeq,
      limit: PROMPTS_PAGE,
      visible: false,
      onlyTypes: PROMPT_EVENT_TYPES,
      eventSchema: args.eventSchema,
    })
    events.push(...page.events)
    if (page.next === undefined) return events
    afterSeq = page.next
  }
}

export const readPromptsIn = async (args: {
  tx: ControlTx
  row: ThreadRow
  afterSeq: number
  held?: PromptMarkFold | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
}): Promise<PromptMarksRead> => {
  const events = await eventsIn(args)
  return {
    fold: events.reduce(stepPromptMarks, args.held ?? EMPTY_PROMPT_FOLD),
    throughSeq: Math.max(args.row.headSeq, args.afterSeq),
  }
}
