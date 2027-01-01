import { ESessionStatus, isFailedFactoryRun } from '@dltech/atlas-core'
import type { FactoryRun, RoutineRunRow, SessionSummary } from '@dltech/atlas-protocol'

import { isRoutineSessionLive, pushedSessionStateOf } from './routine-state'

export enum ERoutineRunState {
  Running = 'running',
  Waiting = 'waiting',
  Completed = 'completed',
  Failed = 'failed',
  Skipped = 'skipped',
  Started = 'started',
}

export const ROUTINE_RUN_WORD: Record<ERoutineRunState, string> = {
  [ERoutineRunState.Running]: 'Running',
  [ERoutineRunState.Waiting]: 'Waiting for you',
  [ERoutineRunState.Completed]: 'Completed',
  [ERoutineRunState.Failed]: 'Failed',
  [ERoutineRunState.Skipped]: 'Skipped',
  [ERoutineRunState.Started]: 'Started',
}

const WAITING_STATES: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.WaitingForOperator,
  ESessionStatus.WaitingForCredentials,
])

const EXPLAINED_STATES: ReadonlySet<ERoutineRunState> = new Set([
  ERoutineRunState.Failed,
  ERoutineRunState.Skipped,
])

export const routineRunStateOf = (run: {
  outcome: RoutineRunRow['outcome']
  state: ESessionStatus | null
}): ERoutineRunState => {
  if (isFailedFactoryRun(run)) return ERoutineRunState.Failed
  if (run.outcome !== 'started') return ERoutineRunState.Skipped
  if (run.state === null) return ERoutineRunState.Started
  if (WAITING_STATES.has(run.state)) return ERoutineRunState.Waiting
  return isRoutineSessionLive(run.state) ? ERoutineRunState.Running : ERoutineRunState.Completed
}

export const liveSessionStatesOf = (
  sessions: readonly SessionSummary[],
): ReadonlyMap<string, ESessionStatus> =>
  new Map(
    sessions.flatMap(({ sessionId, status }) =>
      status === undefined ? [] : [[sessionId, status.state] as const],
    ),
  )

export const routineRunDetailOf = ({
  run,
  lastRun,
  sessions,
}: {
  run: RoutineRunRow
  lastRun: FactoryRun | null
  sessions: readonly SessionSummary[]
}): { state: ERoutineRunState; reason: string | null } => {
  const latest = lastRun?.runId === run.runId ? lastRun : null
  const pushed = pushedSessionStateOf({ sessionId: run.sessionId, sessions })
  const state = routineRunStateOf({
    outcome: run.outcome,
    state: pushed ?? run.state ?? latest?.state ?? null,
  })
  const reason = EXPLAINED_STATES.has(state) ? (run.reason ?? latest?.reason ?? null) : null
  return { state, reason }
}
