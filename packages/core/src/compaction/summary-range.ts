import type { Event, EventOfType } from '../events/envelope'
import { transcriptOfRange } from './render-range'
import { splitsToolCall } from '../record/summary-target'
import { isSurviving, type VisibilityState } from '../record/visibility'
import type { RecordEvent } from '../record/event'
import { loopEventsOf } from '../record/loop-events'
import {
  assistantReplyOf,
  isOperatorMessage,
  SPLIT_BAND_LOW_PERCENT,
  type SplitWindow,
} from './split-window'
import { eventWeightOf } from './split-text'

export type SummaryRange = { fromSeq: number; throughSeq: number; carryReplySeq?: number }

const weightOf = (args: {
  events: readonly Event[]
  fromSeq: number
  throughSeq: number
}): number =>
  args.events.reduce(
    (total, event) =>
      event.seq >= args.fromSeq && event.seq <= args.throughSeq
        ? total + eventWeightOf(event)
        : total,
    0,
  )

const keepsBandOf = (args: {
  events: readonly Event[]
  window: SplitWindow
  throughSeq: number
}): boolean =>
  weightOf({ events: args.events, fromSeq: args.window.fromSeq, throughSeq: args.throughSeq }) >=
  (args.window.weight * SPLIT_BAND_LOW_PERCENT) / 100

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
  const splitEnd = safeCutOf({ events: args.events, fromSeq, throughSeq: args.splitSeq - 1 })
  if (splitEnd === undefined) return undefined
  const movedBack =
    lastReply === undefined || lastReply.seq - 1 < fromSeq
      ? undefined
      : safeCutOf({ events: args.events, fromSeq, throughSeq: lastReply.seq - 1 })
  if (
    movedBack !== undefined &&
    keepsBandOf({ events: args.events, window: args.window, throughSeq: movedBack })
  )
    return { fromSeq, throughSeq: movedBack }
  if (lastReply === undefined || lastReply.seq > splitEnd) return { fromSeq, throughSeq: splitEnd }
  return { fromSeq, throughSeq: splitEnd, carryReplySeq: lastReply.seq }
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
  carryReplySeq?: number | undefined
}): string[] {
  const surviving = args.events.filter((event) => isSurviving(args.visibility, event))
  return currentRequestLines({
    events: loopEventsOf(surviving),
    throughSeq: args.throughSeq,
    ...(args.carryReplySeq === undefined ? {} : { carryReplySeq: args.carryReplySeq }),
  })
}

function currentRequestLines(args: {
  events: readonly Event[]
  throughSeq: number
  carryReplySeq?: number | undefined
}): string[] {
  const kept = args.events.some((event) => event.seq > args.throughSeq && isOperatorMessage(event))
  if (kept) return carriedReplyOf({ events: args.events, seq: args.carryReplySeq, lines: [] })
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
  const lines = [answered, said].filter((line) => line !== '')
  return [...lines, ...carriedReplyOf({ events: args.events, seq: args.carryReplySeq, lines })]
}

const carriedReplyOf = (args: {
  events: readonly Event[]
  seq: number | undefined
  lines: readonly string[]
}): string[] => {
  if (args.seq === undefined) return []
  const event = args.events.find((held) => held.seq === args.seq)
  if (event === undefined || event.type !== 'assistant-said') return []
  const line = transcriptOfRange({ events: [event], throughSeq: event.seq })
  return line === '' || args.lines.includes(line) ? [] : [line]
}
