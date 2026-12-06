import type { CommandHandler } from '@dltech/atlas-commands'
import {
  ECompactionAnchor,
  EModelPurpose,
  SUMMARY_REFUSAL_NOTHING,
  summaryTargetOf,
  transcriptOfRange,
  type Event,
  type EventRef,
  type ModelPort,
  type ThreadId,
} from '@dltech/atlas-core'

import { SUMMARY_INSTRUCTION } from './prompt'
import { summariseArgs } from './spec'

export const REFUSAL_NO_MODEL = 'This session has no model to summarise with'
export const REFUSAL_EMPTY_SUMMARY = 'The summary came back empty'
export const REFUSAL_SUMMARY_FAILED = 'The summary could not be written'

export const SUMMARY_TIMEOUT_MS = 120_000

const summaryFrom = async ({
  model,
  origin,
  threadId,
  transcript,
}: {
  model: ModelPort
  origin: EventRef
  threadId: ThreadId
  transcript: string
}): Promise<string> => {
  const result = await model.step({
    assembled: {
      system: [{ text: SUMMARY_INSTRUCTION }],
      messages: [
        { message: { role: 'user', content: [{ type: 'text', text: transcript }] }, origin },
      ],
    },
    tools: [],
    signal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS),
    call: { purpose: EModelPurpose.Summary, threadId },
  })
  return result.parts
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('')
    .trim()
}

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
  const transcript = transcriptOfRange({ events, fromSeq, throughSeq })
  let summary: string
  try {
    summary = await summaryFrom({ model, origin, threadId: last.threadId, transcript })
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
