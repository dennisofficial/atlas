import type { HostState, RecordEvent } from '@dltech/atlas-core'

export const postedInputAtsOf = (state: HostState): ReadonlyMap<number, string> =>
  new Map([
    ...state.postedAt.recent,
    ...state.pending.pending.map((entry) => [entry.inboxId, entry.at] as const),
  ])

export const bytesOf = (events: readonly RecordEvent[]): number =>
  events.reduce((total, event) => total + JSON.stringify(event).length, 0)
