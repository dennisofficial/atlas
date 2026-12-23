import type { SessionChange } from '@dltech/atlas-protocol'

import type { State } from './memory-state'

export type MemoryTxScope = {
  state: State
  clock: () => string
  presentHosts: ReadonlySet<number>
  pending: SessionChange[]
}
