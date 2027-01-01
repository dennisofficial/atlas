import type { FactoryRun } from '@dltech/atlas-protocol'

import { clockAt } from './routine-format'
import { ERoutineRunState, routineRunStateOf } from './routine-run-state'

export enum EStatusKind {
  Failed = 'failed',
  Waiting = 'waiting',
  Running = 'running',
  Paused = 'paused',
  Finished = 'finished',
  FirstRun = 'first-run',
  Quiet = 'quiet',
}

export type PageStatus = {
  kind: EStatusKind
  title: string
  description: string
  routineId: string | null
  sessionId: string | null
}

export type StandingRoutine = {
  routineId: string
  name: string
  lastRun: Pick<FactoryRun, 'at' | 'outcome' | 'state' | 'reason' | 'sessionId'> | null
}

const NO_REASON = 'The run stopped before it finished. Open it to see why.'

export const runStatusOf = ({
  routines,
  timeZone,
  describeRunning,
}: {
  routines: readonly StandingRoutine[]
  timeZone: string
  describeRunning: (run: { at: string }) => string
}): PageStatus | null => {
  const inState = (state: ERoutineRunState) =>
    routines.flatMap(({ routineId, name, lastRun }) =>
      lastRun !== null && routineRunStateOf(lastRun) === state
        ? [{ routineId, name, run: lastRun }]
        : [],
    )[0]
  const statusFor = (args: {
    kind: EStatusKind
    entry: { routineId: string; run: { sessionId: string | null } }
    title: string
    description: string
  }): PageStatus => ({
    kind: args.kind,
    title: args.title,
    description: args.description,
    routineId: args.entry.routineId,
    sessionId: args.entry.run.sessionId,
  })

  const failed = inState(ERoutineRunState.Failed)
  if (failed !== undefined) {
    return statusFor({
      kind: EStatusKind.Failed,
      entry: failed,
      title: `${failed.name} failed at ${clockAt({ iso: failed.run.at, timeZone })}`,
      description: failed.run.reason ?? NO_REASON,
    })
  }
  const waiting = inState(ERoutineRunState.Waiting)
  if (waiting !== undefined) {
    return statusFor({
      kind: EStatusKind.Waiting,
      entry: waiting,
      title: `${waiting.name} is waiting for you`,
      description: 'Its session stopped and needs you. Open it to go on.',
    })
  }
  const running = inState(ERoutineRunState.Running)
  if (running === undefined) return null
  return statusFor({
    kind: EStatusKind.Running,
    entry: running,
    title: `${running.name} is running`,
    description: describeRunning(running.run),
  })
}
