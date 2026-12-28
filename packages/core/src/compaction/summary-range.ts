import type { Event, EventOfType } from '../events/envelope'
import { transcriptOfRange } from './render-range'
import { splitsToolCall } from '../record/summary-target'
import { isSurviving, type VisibilityState } from '../record/visibility'
import type { RecordEvent } from '../record/event'
import { loopEventsOf } from '../record/loop-events'
import { assistantReplyOf, isOperatorMessage, type SplitWindow } from './split-window'

export type SummaryRange = { fromSeq: number; throughSeq: number }

export function splitRangeOf(args: {
  events: readonly Event[]
  window: SplitWindow
  splitSeq: number
}): SummaryRange | undefined {
  const { fromSeq } = args.window
  if (args.splitSeq <= fromSeq) return undefined
  const lastReply = args.events.findLast(
    (event): event is EventOfType<'assistant-said'> =>
      event.type === 'assistant-said' &&
      event.seq >= fromSeq &&
      event.seq < args.splitSeq &&
      assistantReplyOf(event) !== '',
  )
  let throughSeq = args.splitSeq - 1
  if (lastReply !== undefined && lastReply.seq - 1 >= fromSeq) {
    const cut = lastReply.seq - 1
    if (!splitsToolCall({ events: args.events, fromSeq, throughSeq: cut })) throughSeq = cut
  }
  const safe = safeCutOf({ events: args.events, fromSeq, throughSeq })
  return safe === undefined ? undefined : { fromSeq, throughSeq: safe }
}

const safeCutOf = (args: {
  events: readonly Event[]
  fromSeq: number
  throughSeq: number
}): number | undefined => {
  for (let throughSeq = args.throughSeq; throughSeq >= args.fromSeq; throughSeq -= 1) {
    if (!splitsToolCall({ events: args.events, fromSeq: args.fromSeq, throughSeq }))
      return throughSeq
  }
  return undefined
}

const CARRIED: ReadonlySet<string> = new Set<string>(['nudge'])

function requestStartOf(args: { events: readonly Event[]; index: number }): number {
  let start = args.index
  for (let index = args.index - 1; index >= 0; index -= 1) {
    const event = args.events[index]
    if (event === undefined) break
    if (event.type === 'user-said' && isOperatorMessage(event)) {
      start = index
      continue
    }
    if (!CARRIED.has(event.type)) break
  }
  return start
}

const replyBefore = (args: {
  events: readonly Event[]
  seq: number
}): EventOfType<'assistant-said'> | undefined =>
  args.events.findLast(
    (event): event is EventOfType<'assistant-said'> =>
      event.type === 'assistant-said' && event.seq < args.seq && assistantReplyOf(event) !== '',
  )

export function survivingRequestLines(args: {
  events: readonly RecordEvent[]
  visibility: VisibilityState
  throughSeq: number
}): string[] {
  const surviving = args.events.filter((event) => isSurviving(args.visibility, event))
  return currentRequestLines({ events: loopEventsOf(surviving), throughSeq: args.throughSeq })
}

function currentRequestLines(args: { events: readonly Event[]; throughSeq: number }): string[] {
  const kept = args.events.some((event) => event.seq > args.throughSeq && isOperatorMessage(event))
  if (kept) return []
  const lastIndex = args.events.findLastIndex(isOperatorMessage)
  const last = args.events[lastIndex]
  if (last === undefined || last.type !== 'user-said') return []
  const start = args.events[requestStartOf({ events: args.events, index: lastIndex })]
  const reply = replyBefore({ events: args.events, seq: last.seq })
  const said = transcriptOfRange({
    events: args.events,
    fromSeq: start?.seq ?? last.seq,
    throughSeq: last.seq,
    proseOnly: true,
  })
  const answered =
    reply === undefined ? '' : transcriptOfRange({ events: [reply], throughSeq: reply.seq })
  return [answered, said].filter((line) => line !== '')
}
