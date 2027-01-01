import { ESessionStatus, isFailedFactoryRun } from '@dltech/atlas-core'
import type { FactoryJob, RoutineKpi, RoutineRunRow, SessionSummary } from '@dltech/atlas-protocol'

import { isRoutineSessionLive } from '../routines/routine-state'
import { scheduleSummaryOf } from '../routines/routine-schedule'
import { factoryDayWordOf } from './factory-words'

export enum EFactoryRunState {
  Running = 'running',
  Waiting = 'waiting',
  Completed = 'completed',
  Failed = 'failed',
  Skipped = 'skipped',
  Started = 'started',
}

export const FACTORY_RUN_WORD: Record<EFactoryRunState, string> = {
  [EFactoryRunState.Running]: 'Running',
  [EFactoryRunState.Waiting]: 'Waiting for you',
  [EFactoryRunState.Completed]: 'Completed',
  [EFactoryRunState.Failed]: 'Failed',
  [EFactoryRunState.Skipped]: 'Skipped',
  [EFactoryRunState.Started]: 'Started',
}

const WAITING_STATES: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.WaitingForOperator,
  ESessionStatus.WaitingForCredentials,
])

export const factoryRunStateOf = (run: {
  outcome: RoutineRunRow['outcome']
  state: ESessionStatus | null
}): EFactoryRunState => {
  if (isFailedFactoryRun(run)) return EFactoryRunState.Failed
  if (run.outcome !== 'started') return EFactoryRunState.Skipped
  if (run.state === null) return EFactoryRunState.Started
  if (WAITING_STATES.has(run.state)) return EFactoryRunState.Waiting
  return isRoutineSessionLive(run.state) ? EFactoryRunState.Running : EFactoryRunState.Completed
}

export type FactoryRunEntry = { routineId: string; jobName: string; run: RoutineRunRow }

export const mergedFactoryRunsOf = (args: {
  jobs: readonly { routineId: string; name: string; runs: readonly RoutineRunRow[] }[]
  limit: number
}): readonly FactoryRunEntry[] =>
  args.jobs
    .flatMap(({ routineId, name, runs }) => runs.map((run) => ({ routineId, jobName: name, run })))
    .sort((left, right) => Date.parse(right.run.at) - Date.parse(left.run.at))
    .slice(0, args.limit)

export const liveSessionStatesOf = (
  sessions: readonly SessionSummary[],
): ReadonlyMap<string, ESessionStatus> =>
  new Map(
    sessions.flatMap(({ sessionId, status }) =>
      status === undefined ? [] : [[sessionId, status.state] as const],
    ),
  )

export const withLiveRunStates = (args: {
  jobs: readonly FactoryJob[]
  states: ReadonlyMap<string, ESessionStatus>
}): readonly FactoryJob[] =>
  args.jobs.map((job) => {
    const { lastRun } = job
    const sessionId = lastRun?.sessionId ?? null
    const state = sessionId === null ? undefined : args.states.get(sessionId)
    if (lastRun === null || state === undefined) return job
    return { ...job, lastRun: { ...lastRun, state } }
  })

export const isFailedFactoryJob = (job: FactoryJob): boolean =>
  job.lastRun !== null && isFailedFactoryRun(job.lastRun)

export const isRunningFactoryJob = (job: FactoryJob): boolean =>
  job.lastRun !== null && factoryRunStateOf(job.lastRun) === EFactoryRunState.Running

export const isWaitingFactoryJob = (job: FactoryJob): boolean =>
  job.lastRun !== null && factoryRunStateOf(job.lastRun) === EFactoryRunState.Waiting

export const headlineKpiOf = (job: FactoryJob): RoutineKpi | null => job.routine.kpis?.[0] ?? null

export const listedFactoryJobsOf = (jobs: readonly FactoryJob[]): readonly FactoryJob[] => {
  const listed = jobs.filter(
    (job) => job.routine.enabled || job.lastRun !== null || (job.routine.kpis?.length ?? 0) > 0,
  )
  return listed.length === 0 ? jobs : listed
}

const staleWordOf = (args: {
  job: FactoryJob
  kpi: RoutineKpi
  now: number
  timeZone: string
}): string | null => {
  const { job, kpi, now, timeZone } = args
  const read = kpi.points.at(-1)?.at
  if (read === undefined || job.lastRun === null || !isFailedFactoryJob(job)) return null
  if (Date.parse(read) >= Date.parse(job.lastRun.at)) return null
  return factoryDayWordOf({ iso: read, now, timeZone })
}

export const factoryJobNoteOf = (args: {
  job: FactoryJob
  now: number
  timeZone: string
}): string => {
  const { job } = args
  const kpi = headlineKpiOf(job)
  if (kpi !== null) {
    const stale = staleWordOf({ ...args, kpi })
    return stale === null ? kpi.label : `${kpi.label} · ${stale}`
  }
  return job.routine.enabled ? scheduleSummaryOf(job.routine.cron) : 'Paused'
}
