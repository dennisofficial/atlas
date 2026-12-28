import type { Event, ModelUsage, ReliefChoice, ThreadId } from '@dltech/atlas-core'

export enum EReliefOutcome {
  Rotated = 'rotated',
  Nudged = 'nudged',
  Held = 'held',
}

export type ContextRelief = {
  beforeStep?(args: {
    events: readonly Event[]
    projected: number | null
    window: number
    wait: boolean
    signal: AbortSignal
  }): Promise<boolean>
  decide(args: { events: readonly Event[]; projected: number | null; window: number }): ReliefChoice
  relieve(args: {
    threadId: ThreadId
    choice: ReliefChoice
    projected: number | null
    window: number
    sizes: Readonly<Record<string, number>>
    signal: AbortSignal
    countSpend?:
      | ((usage: ModelUsage | undefined, billedUsd?: number | undefined) => void)
      | undefined
  }): Promise<EReliefOutcome>
}
