import {
  survivingRequestLines,
  transcriptForWindow,
  withoutEarlierSummaries,
  type Event,
  type RecordEvent,
  type SummaryRange,
} from '@dltech/atlas-core'
import { withCarriedRequest, writeSummary } from '@dltech/atlas-native-commands'

import type { AutoSummaryRecord, AutoSummaryRuntime } from './auto-summary'

export const EMPTY_SUMMARY =
  'the model answered with an empty summary, so the history stays as it is'

export class EmptySummaryError extends Error {
  constructor() {
    super(EMPTY_SUMMARY)
    this.name = 'EmptySummaryError'
  }
}

export type WriteSummaryArgs = {
  runtime: AutoSummaryRuntime
  record: AutoSummaryRecord
  loopEvents: readonly Event[]
  range: SummaryRange
  target: RecordEvent
  window: number | null
  signal: AbortSignal
}

export async function writeAutoSummary(args: WriteSummaryArgs): Promise<string> {
  const carried = survivingRequestLines({
    events: args.record.eventCache().windowEvents(),
    visibility: args.record.eventCache().hostState().visibility,
    throughSeq: args.range.throughSeq,
    ...(args.range.carryReplySeq === undefined ? {} : { carryReplySeq: args.range.carryReplySeq }),
  })
  const transcript = transcriptForWindow({
    events: withoutEarlierSummaries(args.loopEvents),
    fromSeq: args.range.fromSeq,
    throughSeq: args.range.throughSeq,
    windowTokens: args.window,
    carriedChars: carried.join('\n').length,
  })
  const summary = await writeSummary({
    model: args.runtime.model,
    origin: { eventId: args.target.id, seq: args.target.seq },
    threadId: args.record.threadId,
    transcript,
    carried,
    signal: args.signal,
  })
  if (summary === '') throw new EmptySummaryError()
  return withCarriedRequest({ summary, carried })
}
