import {
  CALL_TYPES,
  COMMAND_LOG_TYPES,
  RETAINED_TYPES,
  resumableTurnStartOf,
  retainedOf,
  type PluginViewFold,
  type SessionViewState,
  type RecordEvent,
  type VisibilityState,
} from '@dltech/atlas-core'
import type { z } from 'zod'

import { answerReceiptsIn } from './answer-receipts-read'
import type { ControlTx } from './port'
import { currentViewIn } from './session-view-read'
import { supersedingEventsIn } from './superseding-events'
import { decodeStoredEvent, decodeVisibility } from './stored-event'

export const TAIL_BASE_ATTEMPTS = 3

const TAIL_BASE_PAGE = 500

const CALL_TYPE_NAMES: ReadonlySet<string> = new Set(CALL_TYPES)

const RETAINED_BESIDE_CALLS = RETAINED_TYPES.filter((type) => !CALL_TYPE_NAMES.has(type))

export type TailBase = {
  cursor: { seq: number; hash: string }
  view: SessionViewState
  visibility: VisibilityState
  durable: RecordEvent[]
  commandLog: RecordEvent[]
}

const typedEventsIn = async (args: {
  tx: ControlTx
  threadId: string
  throughSeq: number
  onlyTypes: readonly string[]
  onlySeqs?: readonly number[] | undefined
  fromSeq?: number | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
}): Promise<RecordEvent[]> => {
  const events: RecordEvent[] = []
  let afterSeq = (args.fromSeq ?? 1) - 1
  for (;;) {
    const rows = await args.tx.readEvents({
      threadId: args.threadId,
      afterSeq,
      throughSeq: args.throughSeq,
      limit: TAIL_BASE_PAGE,
      onlyTypes: args.onlyTypes,
      onlySeqs: args.onlySeqs,
    })
    events.push(...rows.map((row) => decodeStoredEvent(row, args.eventSchema)))
    const last = rows[rows.length - 1]
    if (last === undefined || rows.length < TAIL_BASE_PAGE) return events
    afterSeq = last.seq
  }
}

type RetainedReadArgs = {
  tx: ControlTx
  threadId: string
  throughSeq: number
  tailFrom: number
  eventSchema?: z.ZodType<RecordEvent> | undefined
}

const retainableCallsIn = async (
  args: RetainedReadArgs & { besideCalls: readonly RecordEvent[] },
): Promise<RecordEvent[]> => {
  const { tx, threadId, throughSeq } = args
  const open = await typedEventsIn({
    ...args,
    onlyTypes: CALL_TYPES,
    onlySeqs: await tx.readOpenCallSeqs({ threadId, throughSeq }),
  })
  const fromSeq = resumableTurnStartOf({ events: args.besideCalls, before: args.tailFrom })
  if (fromSeq === undefined) return open
  return [...open, ...(await typedEventsIn({ ...args, onlyTypes: CALL_TYPES, fromSeq }))]
}

const retainedBeforeIn = async (args: RetainedReadArgs): Promise<RecordEvent[]> => {
  const besideCalls = await typedEventsIn({ ...args, onlyTypes: RETAINED_BESIDE_CALLS })
  const calls = await retainableCallsIn({ ...args, besideCalls })
  const candidates = [...besideCalls, ...calls].sort((left, right) => left.seq - right.seq)
  const superseding = await supersedingEventsIn({ ...args, candidates })
  const receipts = await answerReceiptsIn({ ...args, candidates })
  return retainedOf({
    events: [...candidates, ...superseding, ...receipts],
    before: args.tailFrom,
  })
}

const cursorBeforeIn = async (args: {
  tx: ControlTx
  threadId: string
  tailFrom: number
}): Promise<TailBase['cursor'] | undefined> => {
  return args.tx.readEventCursor({ threadId: args.threadId, seq: args.tailFrom - 1 })
}

export const readTailBaseIn = async (args: {
  tx: ControlTx
  sessionId: string
  threadId: string
  tailFrom: number
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<TailBase | undefined> => {
  const { tx, threadId } = args
  if (args.tailFrom < 2) return undefined
  const view = await currentViewIn({
    tx,
    sessionId: args.sessionId,
    threadId,
    eventSchema: args.eventSchema,
    pluginViews: args.pluginViews,
  })
  const row = await tx.readThread(threadId)
  if (row === undefined || row.headSeq !== view.at) return undefined
  const cursor = await cursorBeforeIn({ tx, threadId, tailFrom: args.tailFrom })
  if (cursor === undefined) return undefined
  const throughSeq = args.tailFrom - 1
  return {
    cursor,
    view,
    visibility: decodeVisibility(row.visibility),
    durable: await retainedBeforeIn({ ...args, throughSeq }),
    commandLog: await typedEventsIn({
      tx,
      threadId,
      throughSeq,
      onlyTypes: [...COMMAND_LOG_TYPES],
      eventSchema: args.eventSchema,
    }),
  }
}
