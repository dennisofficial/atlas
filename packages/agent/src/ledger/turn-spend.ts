import type { ClockPort, ModelUsage, RunId, ThreadId } from '@dltech/atlas-core'

import type { TurnLedgerPort } from './turn-ledger.port'
import type { TelemetryPort } from '@dltech/atlas-observability'

export type TurnLedgerDeps = {
  ledger?: TurnLedgerPort | undefined
  clock?: ClockPort | undefined
  onLedgerFailure?: ((error: unknown) => void) | undefined
  telemetry?: TelemetryPort | undefined
}

export type TurnSpendTally = {
  countStep(usage: ModelUsage | undefined, billedUsd?: number | undefined): void
  countRelief(usage: ModelUsage | undefined, billedUsd?: number | undefined): void
  settle(args: {
    threadId: ThreadId
    runId: RunId
    status: string
    failureKind?: string
  }): Promise<void>
}
