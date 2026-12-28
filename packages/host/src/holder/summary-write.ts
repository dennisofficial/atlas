import {
  survivingRequestLines,
  withoutEarlierSummaries,
  type Event,
  type RecordEvent,
  type SummaryRange,
} from '@dltech/atlas-core'
import {
  SUMMARY_TIMEOUT_MS,
  summaryRequestCharsOf,
  withCarriedRequest,
  writeSummary,
  writeWithFittingTranscript,
} from '@dltech/atlas-native-commands'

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
  const written = await writeWithFittingTranscript({
    events: withoutEarlierSummaries(args.loopEvents),
    fromSeq: args.range.fromSeq,
    throughSeq: args.range.throughSeq,
    windowTokens: args.window,
    carriedChars: carried.join('\n').length,
    requestCharsOf: (transcript) => summaryRequestCharsOf({ transcript, carried }),
    timeoutMs: SUMMARY_TIMEOUT_MS,
    signal: args.signal,
    write: ({ transcript, signal }) =>
      writeSummary({
        model: args.runtime.model,
        origin: { eventId: args.target.id, seq: args.target.seq },
        threadId: args.record.threadId,
        transcript,
        carried,
        signal,
      }),
  })
  if (written.result === '') throw new EmptySummaryError()
  return withCarriedRequest({ summary: written.result, carried })
}
