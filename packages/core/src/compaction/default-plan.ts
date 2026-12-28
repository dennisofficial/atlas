import type { Event } from '../events/envelope'
import { contextPressure } from '../models/pressure'
import { CHARS_PER_TOKEN } from '../budget/tokens'
import { compactionTarget } from './compaction-target'
import { transcriptOfRange } from './render-range'
import { compactedThrough, compactionWatermark } from './watermark'

export type CompactionSettings = {
  /** The fraction of the context window at which compaction starts. */
  threshold: number
  /** How many recent tokens stay word for word beside the summary. */
  keepRecentTokens: number
  /** The characters a kept tool result may spend before it is shortened. */
  toolResultChars: number
}

export const DEFAULT_COMPACTION: CompactionSettings = {
  threshold: 0.9,
  keepRecentTokens: 20_000,
  toolResultChars: 2_000,
}

export type CompactionDue = { throughSeq: number; fromSeq: number; replaced: number }

const CUTS_AT: ReadonlySet<Event['type']> = new Set<Event['type']>([
  'user-said',
  'assistant-said',
  'tool-result',
  'tool-denied',
])

const targetsOf = (events: readonly Event[]): readonly number[] => {
  const floor = compactedThrough(events)
  return events
    .filter((event) => CUTS_AT.has(event.type) && event.seq > floor)
    .map((event) => event.seq)
}

const keptCharsOf = (args: {
  events: readonly Event[]
  throughSeq: number
  toolResultChars: number
}): number =>
  transcriptOfRange({
    events: args.events,
    fromSeq: args.throughSeq + 1,
    throughSeq: args.events.at(-1)?.seq ?? args.throughSeq,
    payloadLimit: args.toolResultChars,
  }).length

const keepBudgetOf = (args: { settings: CompactionSettings; window: number }): number =>
  Math.min(args.settings.keepRecentTokens, Math.floor((args.window * args.settings.threshold) / 2))

/** The prefix the default compaction covers, or nothing when the thread is not due yet. */
export function compactionDue(args: {
  events: readonly Event[]
  projected: number | null
  window: number
  settings?: CompactionSettings | undefined
}): CompactionDue | undefined {
  const settings = args.settings ?? DEFAULT_COMPACTION
  const { projected, window, events } = args
  if (projected === null || window <= 0) return undefined
  if (contextPressure({ used: projected, window }).fraction < settings.threshold) return undefined
  const budget = keepBudgetOf({ settings, window }) * CHARS_PER_TOKEN
  const usable = targetsOf(events).filter(
    (throughSeq) =>
      compactionTarget({ events, throughSeq }).allowed &&
      events.some((event) => event.seq <= throughSeq),
  )
  if (usable.length === 0) return undefined
  const chosen =
    usable.find(
      (throughSeq) =>
        keptCharsOf({ events, throughSeq, toolResultChars: settings.toolResultChars }) <= budget,
    ) ?? usable.at(-1)
  if (chosen === undefined || chosen <= compactedThrough(events)) return undefined
  const prior = compactionWatermark(events)
  const fromSeq = prior?.fromSeq ?? events[0]?.seq ?? 1
  const replaced = events.filter((event) => event.seq >= fromSeq && event.seq <= chosen).length
  return { throughSeq: chosen, fromSeq, replaced }
}
