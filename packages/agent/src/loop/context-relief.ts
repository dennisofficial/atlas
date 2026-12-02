import type { ThreadId } from '@dltech/atlas-core'

export enum EReliefOutcome {
  Rotated = 'rotated',
  Held = 'held',
}

export type ContextRelief = {
  atPercent: () => number
  relieve(args: {
    threadId: ThreadId
    percent: number
    signal: AbortSignal
  }): Promise<EReliefOutcome>
}
