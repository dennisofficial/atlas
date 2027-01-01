import { EJobKind, EKpiBetter, ESessionStatus } from '@dltech/atlas-core'
import type { FactoryJob, FactoryRun, RoutineKpi } from '@dltech/atlas-protocol'

import { factoryJobFixture, factoryRunFixture } from './factory-fixtures'

export const STORY_HOUR = 60 * 60 * 1000
export const STORY_DAY = 24 * STORY_HOUR

export const storyAgo = (ms: number): string => new Date(Date.now() - ms).toISOString()

export const storyDayAt = (args: { days: number; hour: number }): string => {
  const date = new Date(Date.now() + args.days * STORY_DAY)
  date.setHours(args.hour, 0, 0, 0)
  return date.toISOString()
}

const pointsOf = (values: readonly number[]): RoutineKpi['points'] =>
  values.map((value, index) => ({ at: storyAgo((values.length - index) * STORY_DAY), value }))

const kpiOf = (args: {
  key: string
  label: string
  unit?: string
  values: readonly number[]
}): RoutineKpi => ({
  key: args.key,
  label: args.label,
  unit: args.unit ?? '',
  better: EKpiBetter.Lower,
  target: null,
  points: pointsOf(args.values),
})

export const storyRun = (over: Partial<FactoryRun> = {}): FactoryRun =>
  factoryRunFixture({ at: storyDayAt({ days: 0, hour: 7 }), ...over })

const jobOf = (args: Parameters<typeof factoryJobFixture>[0], hour: number): FactoryJob => {
  const job = factoryJobFixture(args)
  const next = storyDayAt({ days: 1, hour })
  return {
    ...job,
    nextRunAt: next,
    routine: { ...job.routine, nextRunAt: next },
    lastRun: storyRun(),
  }
}

export const testHealthJob = jobOf(
  {
    kpis: [
      kpiOf({
        key: 'ci',
        label: 'CI time on a PR',
        unit: 'min',
        values: [8.4, 7.9, 8.1, 7.5, 7.7, 7.6, 7.3, 7.5, 7.1, 6.7],
      }),
    ],
  },
  7,
)

export const dependenciesJob = jobOf(
  {
    kind: EJobKind.Dependencies,
    name: 'Dependencies',
    cron: '0 8 * * *',
    kpis: [
      kpiOf({
        key: 'findings',
        label: 'High-severity dependency findings',
        values: [44, 43, 43, 40, 38, 39, 36, 35, 35, 29],
      }),
      kpiOf({
        key: 'outdated',
        label: 'Outdated direct dependencies',
        values: [34, 33, 29, 28, 28, 25, 21, 21, 21, 19],
      }),
    ],
  },
  8,
)

export const simplifyJob = jobOf(
  {
    kind: EJobKind.Simplify,
    name: 'Simplify',
    cron: '0 9 * * 1-5',
    kpis: [
      kpiOf({
        key: 'dupes',
        label: 'Duplicate code blocks',
        values: [17, 14, 13, 13, 13, 11, 11, 10, 9, 8],
      }),
    ],
  },
  9,
)

export const STORY_JOBS: readonly FactoryJob[] = [testHealthJob, dependenciesJob, simplifyJob]

export const FAILED_JOBS: readonly FactoryJob[] = [
  testHealthJob,
  {
    ...dependenciesJob,
    lastRun: storyRun({
      at: storyDayAt({ days: 0, hour: 8 }),
      outcome: 'failed',
      reason: 'The package registry timed out. No PR was opened.',
      sessionId: 's-failed',
    }),
  },
  simplifyJob,
]

export const WAITING_JOBS: readonly FactoryJob[] = [
  testHealthJob,
  {
    ...dependenciesJob,
    lastRun: storyRun({
      at: storyDayAt({ days: 0, hour: 8 }),
      sessionId: 's-waiting',
      state: ESessionStatus.WaitingForOperator,
    }),
  },
  simplifyJob,
]

export const NEW_JOBS: readonly FactoryJob[] = STORY_JOBS.map((job) => ({
  ...job,
  lastRun: null,
  routine: { ...job.routine, kpis: [] },
}))
