import type { EventDraft, IdPort, ThreadId } from '@dltech/atlas-core'
import type { LoopTurnRunner, TurnOutcome } from '@dltech/atlas-agent'

import type { TurnControls } from './controls'
import type { EventHub } from './events'
import type { SdkIntake } from './intake'
import type { AgentRuntime } from './runtime'
import type { SdkRecord } from './store-record'
import type { TurnCost } from './spend-ledger'
import type { Tooling } from './tools'
import type { TurnResult } from './types'

export type TurnDriverArgs<T> = {
  runner: LoopTurnRunner
  intake: SdkIntake
  hub: EventHub
  threadId: ThreadId
  record: SdkRecord
  ids: IdPort
  tooling: Tooling
  runtime: AgentRuntime | undefined
  controls: TurnControls
  reportTurn: (outcome: TurnOutcome) => void
  result: (outcome: TurnOutcome, spendMark: number) => Promise<TurnResult<T>>
  beginSpend: () => number
  turnSpend: (mark: number) => TurnCost | undefined
  resolveModel: () => Promise<unknown>
  interruptedOutcome: () => TurnOutcome
  resetResult?: (() => void) | undefined
  settledResult?: (() => boolean) | undefined
  continueTurn?: ((outcome: TurnOutcome) => Promise<readonly EventDraft[] | undefined>) | undefined
}
