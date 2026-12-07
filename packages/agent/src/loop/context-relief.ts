import type { Event, ReliefChoice, ThreadId } from '@dltech/atlas-core'

export enum EReliefOutcome {
  Rotated = 'rotated',
  Nudged = 'nudged',
  Held = 'held',
}

export type ContextRelief = {
  decide(args: { events: readonly Event[]; projected: number | null; window: number }): ReliefChoice
  relieve(args: {
    threadId: ThreadId
    choice: ReliefChoice
    projected: number | null
    window: number
    sizes: Readonly<Record<string, number>>
    signal: AbortSignal
  }): Promise<EReliefOutcome>
}
