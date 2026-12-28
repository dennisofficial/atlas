import type { PauseSignal } from '@dltech/atlas-agent'

import type { ContextSeedGate } from './context-seed'
import type { HeldEnding } from './held-ending'
import type { HeldObservation } from './held-observation'
import type { HeldPrepare } from './held-prepare'
import type { HeldSessionDeps } from './held-session-deps'
import type { HeldTurns } from './held-turns'
import type { ETakeoverLap, TakeOverFirstStep } from './held-takeover'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export type Lapped = <T>(args: { lap: ETakeoverLap; work: () => Promise<T> }) => Promise<T>

export type HeldActionArgs = {
  deps: HeldSessionDeps
  turns: HeldTurns
  prepare: HeldPrepare
  seed: ContextSeedGate
  ending: HeldEnding
  pause: PauseSignal
  wakeSignal: AbortSignal
  draining(): boolean
  runtime(): SessionRuntime | undefined
  record(): SessionRecord | undefined
  observation(): HeldObservation | undefined
  childrenRunning(): number
  runningAgents(): readonly string[]
  summaryRunning(): boolean
  abandonSummary(): Promise<void>
  settleCrew(): Promise<boolean>
  rotationPending(): Promise<boolean>
  holdUntil(): string | null
  clearHold(): Promise<void>
  takeOverFirstStep(first: TakeOverFirstStep): void
  request(): void
}
