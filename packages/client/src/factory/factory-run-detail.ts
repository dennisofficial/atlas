import type { FactoryRun, RoutineRunRow, SessionSummary } from '@dltech/atlas-protocol'

import { pushedSessionStateOf } from '../routines/routine-state'
import { type EFactoryRunState, factoryRunStateOf } from './factory-jobs'

export const factoryRunDetailOf = ({
  run,
  lastRun,
  sessions,
}: {
  run: RoutineRunRow
  lastRun: FactoryRun | null
  sessions: readonly SessionSummary[]
}): { state: EFactoryRunState; reason: string | null } => {
  const latest = lastRun?.runId === run.runId ? lastRun : null
  const state =
    latest?.state ?? pushedSessionStateOf({ sessionId: run.sessionId, sessions }) ?? null
  return {
    state: factoryRunStateOf({ outcome: run.outcome, state }),
    reason: run.reason ?? latest?.reason ?? null,
  }
}
