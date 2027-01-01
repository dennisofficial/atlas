import type { FactoryJob } from '@dltech/atlas-protocol'

import { timeWordsOf } from '../routines/routine-day-words'
import { EStatusKind, runStatusOf, type PageStatus } from '../routines/routine-run-status'

export const nextFactoryRunOf = (jobs: readonly FactoryJob[]): string | null => {
  const due = jobs.flatMap((job) => (job.nextRunAt === null ? [] : [job.nextRunAt])).sort()
  return due[0] ?? null
}

const quietStatusOf = (args: { kind: EStatusKind; title: string; description: string }) => ({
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
}): PageStatus | null => {
  const { jobs, now, timeZone } = args
  const status = runStatusOf({
    routines: jobs.map(({ routine: { routineId, name }, lastRun }) => ({
      routineId,
      name,
      lastRun,
    })),
    timeZone,
    describeRunning: () => 'The session is checking for new work. Your schedule hasn’t changed.',
  })
  if (status !== null) return status
  if (args.decisionCount !== 0 || args.shippedCount > 0) return null
  const next = nextFactoryRunOf(jobs)
  if (next !== null && jobs.every((job) => job.lastRun === null)) {
    return quietStatusOf({
      kind: EStatusKind.FirstRun,
      title: 'Factory is on',
      description: `First run: ${timeWordsOf({ iso: next, now, timeZone })}.`,
    })
  }
  return quietStatusOf({
    kind: EStatusKind.Quiet,
    title: 'Nothing needs your attention',
    description:
      next === null
        ? 'Every job is paused.'
        : 'No decisions waiting and nothing shipped since your last visit.',
  })
}
