import { ESessionStatus, isFailedFactoryRun } from '@dltech/atlas-core'
import type { FactoryJob, RoutineKpi, RoutineRunRow } from '@dltech/atlas-protocol'

import { dayWordOf } from '../routines/routine-day-words'
import { ERoutineRunState, routineRunStateOf } from '../routines/routine-run-state'
import { scheduleSummaryOf } from '../routines/routine-schedule'

export type FactoryRunEntry = { routineId: string; jobName: string; run: RoutineRunRow }

export const mergedFactoryRunsOf = (args: {
  jobs: readonly { routineId: string; name: string; runs: readonly RoutineRunRow[] }[]
  limit: number
}): readonly FactoryRunEntry[] =>
  args.jobs
    .flatMap(({ routineId, name, runs }) => runs.map((run) => ({ routineId, jobName: name, run })))
    .sort((left, right) => Date.parse(right.run.at) - Date.parse(left.run.at))
    .slice(0, args.limit)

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
  job.lastRun !== null && routineRunStateOf(job.lastRun) === ERoutineRunState.Running

export const isWaitingFactoryJob = (job: FactoryJob): boolean =>
  job.lastRun !== null && routineRunStateOf(job.lastRun) === ERoutineRunState.Waiting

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
  return dayWordOf({ iso: read, now, timeZone })
}

export const factoryJobNoteOf = (args: {
  job: FactoryJob
  now: number
  timeZone: string
}): string => {
  const { job } = args
  const kpi = headlineKpiOf(job)
  const paused = job.routine.enabled ? null : 'Paused'
  if (kpi === null) return paused ?? scheduleSummaryOf(job.routine.cron)
  return [paused, kpi.label, staleWordOf({ ...args, kpi })]
    .filter((part) => part !== null)
    .join(' · ')
}
