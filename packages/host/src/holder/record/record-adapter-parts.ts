import { toLoopEvent, type Event, type HostState, type RecordEvent } from '@dltech/atlas-core'

import type { RecordCache } from './record-cache'

export const committedLoopEventsOf = (args: { cache: RecordCache; afterSeq: number }): Event[] => {
  const committed: Event[] = []
  for (const event of args.cache.tail(args.afterSeq)) {
    const loop = toLoopEvent({ event: args.cache.resolvedEvent(event) })
    if (loop !== undefined) committed.push(loop)
  }
  return committed
}

export const postedInputAtsOf = (state: HostState): ReadonlyMap<number, string> =>
  new Map([
    ...state.postedAt.recent,
    ...state.pending.pending.map((entry) => [entry.inboxId, entry.at] as const),
  ])

export const bytesOf = (events: readonly RecordEvent[]): number =>
  events.reduce((total, event) => total + JSON.stringify(event).length, 0)
