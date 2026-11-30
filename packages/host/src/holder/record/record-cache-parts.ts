import { chainHash, type LogHead, type RecordEvent, type VisibilityState } from '@dltech/atlas-core'

import { ERecordLoadPath } from './record-load-meter'
import type { RecordCache } from './record-cache'

export const revealsHidden = (args: { state: VisibilityState; event: RecordEvent }): boolean => {
  const { event } = args
  if (event.type !== 'history-rewound') return false
  return args.state.spans.some((span) => span.createdAt > event.toSeq)
}

export const editsHistory = (event: RecordEvent): boolean =>
  event.type === 'history-rewound' || event.type === 'history-summarised'

export const loadPathOf = (args: {
  resumed: RecordCache | undefined
  cache: RecordCache
  pages: number
}): ERecordLoadPath => {
  if (args.resumed === undefined) return ERecordLoadPath.Cold
  if (args.cache !== args.resumed) return ERecordLoadPath.Refill
  return args.pages === 0 ? ERecordLoadPath.Hit : ERecordLoadPath.Suffix
}

const eventBytes = (event: RecordEvent): number => JSON.stringify(event).length

export const eventsBytes = (events: readonly RecordEvent[]): number =>
  events.reduce((total, event) => total + eventBytes(event), 0)

export const eventsPastCached = (args: {
  cached: readonly RecordEvent[]
  events: readonly RecordEvent[]
}): readonly RecordEvent[] => {
  const lastSeq = args.cached[args.cached.length - 1]?.seq ?? 0
  const first = args.events[0]
  if (first === undefined || first.seq > lastSeq) return args.events
  return args.events.filter((event) => event.seq > lastSeq)
}

export const chainIntactAt = (args: { events: readonly RecordEvent[]; head: LogHead }): boolean => {
  const last = args.events[args.events.length - 1]
  if (last === undefined) return false
  return last.seq === args.head.seq && chainHash(last) === args.head.hash
}
