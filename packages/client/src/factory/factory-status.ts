import type { FactoryJob } from '@dltech/atlas-protocol'

import { isFailedFactoryJob, isRunningFactoryJob, isWaitingFactoryJob } from './factory-jobs'
import { factoryTimeWordsOf } from './factory-words'

export enum EFactoryStatus {
  Failed = 'failed',
  Waiting = 'waiting',
  Running = 'running',
  FirstRun = 'first-run',
  Quiet = 'quiet',
}

export type FactoryStatus = {
  kind: EFactoryStatus
  title: string
  description: string
  routineId: string | null
  sessionId: string | null
}

const NO_REASON = 'The run stopped before it finished. Open it to see why.'

const jobStatusOf = (args: {
  kind: EFactoryStatus
  job: FactoryJob
  title: string
  description: string
}): FactoryStatus => ({
  kind: args.kind,
  title: args.title,
  description: args.description,
  routineId: args.job.routine.routineId,
  sessionId: args.job.lastRun?.sessionId ?? null,
})

export const nextFactoryRunOf = (jobs: readonly FactoryJob[]): string | null => {
  const due = jobs.flatMap((job) => (job.nextRunAt === null ? [] : [job.nextRunAt])).sort()
  return due[0] ?? null
}

const clockOf = (args: { iso: string; timeZone: string }): string =>
  new Date(args.iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: args.timeZone,
  })

const quietStatusOf = (args: { kind: EFactoryStatus; title: string; description: string }) => ({
  ...args,
  routineId: null,
  sessionId: null,
})

export const factoryStatusOf = (args: {
  jobs: readonly FactoryJob[]
  decisionCount: number | null
  shippedCount: number
  now: number
  timeZone: string
}): FactoryStatus | null => {
  const { jobs, now, timeZone } = args
  const failed = jobs.find(isFailedFactoryJob)
  if (failed?.lastRun) {
    return jobStatusOf({
      kind: EFactoryStatus.Failed,
      job: failed,
      title: `${failed.routine.name} failed at ${clockOf({ iso: failed.lastRun.at, timeZone })}`,
      description: failed.lastRun.reason ?? NO_REASON,
    })
  }
  const waiting = jobs.find(isWaitingFactoryJob)
  if (waiting !== undefined) {
    return jobStatusOf({
      kind: EFactoryStatus.Waiting,
      job: waiting,
      title: `${waiting.routine.name} is waiting for you`,
      description: 'Its session stopped until you answer. Open it to go on.',
    })
  }
  const running = jobs.find(isRunningFactoryJob)
  if (running !== undefined) {
    return jobStatusOf({
      kind: EFactoryStatus.Running,
      job: running,
      title: `${running.routine.name} is running`,
      description: 'The session is checking for new work. Your schedule hasn’t changed.',
    })
  }
  if (args.decisionCount !== 0 || args.shippedCount > 0) return null
  const next = nextFactoryRunOf(jobs)
  if (next !== null && jobs.every((job) => job.lastRun === null)) {
    return quietStatusOf({
      kind: EFactoryStatus.FirstRun,
      title: 'Factory is on',
      description: `First run: ${factoryTimeWordsOf({ iso: next, now, timeZone })}.`,
    })
  }
  return quietStatusOf({
    kind: EFactoryStatus.Quiet,
    title: 'Nothing needs your attention',
    description:
      next === null
        ? 'Every job is paused.'
        : 'No decisions waiting and nothing shipped since your last visit.',
  })
}
