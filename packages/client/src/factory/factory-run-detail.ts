import type { FactoryRun, RoutineRunRow, SessionSummary } from '@dltech/atlas-protocol'

import { pushedSessionStateOf } from '../routines/routine-state'
import { EFactoryRunState, factoryRunStateOf } from './factory-jobs'

const EXPLAINED_STATES: ReadonlySet<EFactoryRunState> = new Set([
  EFactoryRunState.Failed,
  EFactoryRunState.Skipped,
])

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
  const pushed = pushedSessionStateOf({ sessionId: run.sessionId, sessions })
  const state = factoryRunStateOf({
    outcome: run.outcome,
    state: pushed ?? run.state ?? latest?.state ?? null,
  })
  const reason = EXPLAINED_STATES.has(state) ? (run.reason ?? latest?.reason ?? null) : null
  return { state, reason }
}
