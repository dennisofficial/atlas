import type { CommandHandler } from '@dltech/atlas-commands'
import {
  ECompactionAnchor,
  SUMMARY_REFUSAL_NOTHING,
  summaryTargetOf,
  survivingRequestLines,
  type Event,
} from '@dltech/atlas-core'

import { writeWithFittingTranscript } from '../compaction/transcript-retry'
import { summariseArgs } from './spec'
import {
  SUMMARY_TIMEOUT_MS,
  summaryRequestCharsOf,
  withCarriedRequest,
  writeSummary,
} from './write'

export { SUMMARY_TIMEOUT_MS }

export const REFUSAL_NO_MODEL = 'This session has no model to summarise with'
export const REFUSAL_EMPTY_SUMMARY = 'The summary came back empty'
export const REFUSAL_SUMMARY_FAILED = 'The summary could not be written'

const beforeLastMessage = (events: readonly Event[]): number | undefined => {
  const last = events.findLast((event) => event.type === 'user-said')
  if (last === undefined || last.seq < 2) return undefined
  return last.seq - 1
}

export const summariseHandler: CommandHandler<unknown> = async ({
  args,
  inboxId,
  model,
  visibleEvents,
  logEvents,
  visibility,
  windowTokens,
  append,
  log,
}) => {
  const parsed = summariseArgs.safeParse(args)
  if (!parsed.success) return { kind: 'refused', reason: parsed.error.message }
  if (model === undefined) return { kind: 'refused', reason: REFUSAL_NO_MODEL }
  const events = visibleEvents()
  const throughSeq = parsed.data.throughSeq ?? beforeLastMessage(events)
  if (throughSeq === undefined) return { kind: 'refused', reason: SUMMARY_REFUSAL_NOTHING }
  const target = summaryTargetOf({ events, throughSeq })
  if (!target.ok) return { kind: 'refused', reason: target.reason }
  const { fromSeq } = target
  const last = events.findLast((event) => event.seq <= throughSeq)
  if (last === undefined) return { kind: 'refused', reason: SUMMARY_REFUSAL_NOTHING }
  const origin = { eventId: last.id, seq: last.seq }
  const carried = survivingRequestLines({
    events: logEvents(),
    visibility: visibility(),
    throughSeq,
  })
  let summary: string
  try {
    const written = await writeWithFittingTranscript({
      events,
      fromSeq,
      throughSeq,
      windowTokens: windowTokens?.() ?? null,
      carriedChars: carried.join('\n').length,
      requestCharsOf: (transcript) => summaryRequestCharsOf({ transcript, carried }),
      timeoutMs: SUMMARY_TIMEOUT_MS,
      write: ({ transcript, signal }) =>
        writeSummary({ model, origin, threadId: last.threadId, transcript, carried, signal }),
    })
    summary = withCarriedRequest({ summary: written.result, carried })
  } catch (failure) {
    const detail = failure instanceof Error ? failure.message : String(failure)
    return { kind: 'refused', reason: `${REFUSAL_SUMMARY_FAILED}: ${detail}` }
  }
  if (summary.length === 0) return { kind: 'refused', reason: REFUSAL_EMPTY_SUMMARY }
  await append([
    {
      type: 'history-summarised',
      fromSeq,
      throughSeq,
      anchor: ECompactionAnchor.Prefix,
      summary,
      inboxId,
    },
  ])
  log(`summarised seq ${fromSeq} through ${throughSeq}`)
  return { kind: 'done' }
}
