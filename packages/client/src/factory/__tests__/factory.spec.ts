import { describe, expect, it } from 'bun:test'

import { EKpiBetter, ESessionStatus } from '@dltech/atlas-core'

import {
  EFactoryProjectState,
  EFactoryRunState,
  EFactoryStatus,
  EJobFrequency,
  FACTORY_VISIT_GAP_MS,
  factoryDayTimeOf,
  factoryJobNoteOf,
  factoryProjectBadgesOf,
  factoryProjectLineOf,
  factoryProjectStateOf,
  factoryRunStateOf,
  factoryStatusOf,
  factoryTimeWordsOf,
  factoryVisitFrom,
  factoryVisitOf,
  jobCronOf,
  jobScheduleOf,
  jobScheduleShortOf,
  listedFactoryJobsOf,
  mergedFactoryRunsOf,
  orderedFactoryProjectsOf,
  timezoneLabelOf,
  withLiveRunStates,
} from '../index'
import { AT, jobOf, NOW, runOf, summaryOf } from './fixtures'

const timeZone = 'UTC'

const kpi = {
  key: 'ci',
  label: 'CI time on a PR',
  unit: 'min',
  better: EKpiBetter.Lower,
  target: null,
  points: [{ at: '2026-12-31T07:00:00.000Z', value: 6.7 }],
}

const failedRun = runOf({ state: ESessionStatus.Failed, reason: 'The registry timed out.' })

const statusOf = (args: Partial<Parameters<typeof factoryStatusOf>[0]>) =>
  factoryStatusOf({
    jobs: [jobOf({ lastRun: runOf() })],
    decisionCount: 0,
    shippedCount: 0,
    now: NOW,
    timeZone,
    ...args,
  })

describe('time words', () => {
  it('names the day relative to now in the given zone', () => {
    const words = (iso: string, zone = 'UTC') =>
      factoryTimeWordsOf({ iso, now: NOW, timeZone: zone })

    expect(words('2027-01-01T18:00:00.000Z')).toBe('Today at 18:00')
    expect(words('2027-01-02T07:00:00.000Z')).toBe('Tomorrow at 07:00')
    expect(words('2027-01-04T08:00:00.000Z')).toBe('Monday at 08:00')
    expect(words('2026-12-31T08:00:00.000Z')).toBe('Yesterday at 08:00')
    expect(words('2027-02-03T08:00:00.000Z')).toBe('3 Feb at 08:00')
    expect(words('2027-01-02T03:00:00.000Z', 'America/New_York')).toBe('Today at 22:00')
  })

  it('writes a run as a day and a time', () => {
    const line = (iso: string) => factoryDayTimeOf({ iso, now: NOW, timeZone })

    expect(line(AT)).toBe('Today · 08:00')
    expect(line('2026-12-28T08:00:00.000Z')).toBe('Monday · 08:00')
  })

  it('names a timezone by its city', () => {
    expect(timezoneLabelOf('America/New_York')).toBe('New York time')
    expect(timezoneLabelOf('UTC')).toBe('UTC')
  })
})

describe('the list of projects', () => {
  it('tells a project without a factory from one that is off', () => {
    expect(factoryProjectStateOf(summaryOf({ factory: null }))).toBe(EFactoryProjectState.None)
    expect(factoryProjectStateOf(summaryOf({ factory: { enabled: false } }))).toBe(
      EFactoryProjectState.Off,
    )
  })

  it('says what happened in one line', () => {
    const line = (over: Parameters<typeof summaryOf>[0], hasRun = true) =>
      factoryProjectLineOf({ summary: summaryOf(over), hasRun })
    const failed = { routineId: 'r', name: 'Dependencies', at: AT, reason: null, sessionId: null }

    expect(line({ factory: null })).toBe('Choose jobs and a schedule')
    expect(line({ factory: { enabled: false } })).toBe('Off. Jobs and backlog are kept')
    expect(line({ failedJobs: [failed] })).toBe('Dependencies failed')
    expect(line({ failedJobs: [failed, failed] })).toBe('2 jobs failed')
    expect(line({ shipped: 2, inReview: 1 })).toBe('2 shipped · 1 in review')
    expect(line({}, false)).toBe('First run scheduled')
    expect(line({})).toBe('No changes needed')
  })

  it('badges decisions, failures and factories that are off', () => {
    const failed = { routineId: 'r', name: 'Docs', at: AT, reason: null, sessionId: null }

    expect(factoryProjectBadgesOf(summaryOf())).toEqual([])
    expect(
      factoryProjectBadgesOf(summaryOf({ decisions: 2, failedJobs: [failed] })).map(
        (badge) => badge.label,
      ),
    ).toEqual(['2', 'Failed'])
    expect(
      factoryProjectBadgesOf(summaryOf({ factory: null })).map((badge) => badge.label),
    ).toEqual(['Off'])
  })

  it('puts factories that are on first and projects without one last', () => {
    const ordered = orderedFactoryProjectsOf([
      summaryOf({ projectId: 'none', factory: null }),
      summaryOf({ projectId: 'off', factory: { enabled: false } }),
      summaryOf({ projectId: 'on' }),
    ])

    expect(ordered.map((summary) => summary.projectId)).toEqual(['on', 'off', 'none'])
  })
})

describe('what a project page says about its jobs', () => {
  it('leads with a failed job, even when a decision waits', () => {
    const status = statusOf({
      jobs: [jobOf({ name: 'Dependencies', lastRun: failedRun })],
      decisionCount: 1,
    })

    expect(status).toEqual({
      kind: EFactoryStatus.Failed,
      title: 'Dependencies failed at 08:00',
      description: 'The registry timed out.',
      routineId: 'rt-Dependencies',
      sessionId: 's-1',
    })
  })

  it('says which job runs', () => {
    const status = statusOf({
      jobs: [jobOf({ lastRun: runOf({ state: ESessionStatus.Thinking }) })],
    })

    expect(status?.kind).toBe(EFactoryStatus.Running)
    expect(status?.title).toBe('Test health is running')
  })

  it('names the first run of a factory that has none', () => {
    const status = statusOf({ jobs: [jobOf()] })

    expect(status?.kind).toBe(EFactoryStatus.FirstRun)
    expect(status?.description).toBe('First run: Tomorrow at 07:00.')
  })

  it('never calls a factory quiet before the decisions are known', () => {
    expect(statusOf({ decisionCount: null })).toBeNull()
    expect(
      statusOf({ jobs: [jobOf({ name: 'Dependencies', lastRun: failedRun })], decisionCount: null })
        ?.kind,
    ).toBe(EFactoryStatus.Failed)
  })

  it('is quiet only when nothing waits and nothing shipped', () => {
    expect(statusOf({})?.kind).toBe(EFactoryStatus.Quiet)
    expect(statusOf({ decisionCount: 1 })).toBeNull()
    expect(statusOf({ shippedCount: 1 })).toBeNull()
    expect(statusOf({ jobs: [jobOf({ enabled: false, lastRun: runOf() })] })?.description).toBe(
      'Every job is paused.',
    )
  })

  it('takes the state of a run from the sessions that are pushed', () => {
    const [job] = withLiveRunStates({
      jobs: [jobOf({ lastRun: runOf({ state: ESessionStatus.Thinking }) })],
      states: new Map([['s-1', ESessionStatus.Failed]]),
    })

    expect(job?.lastRun?.state).toBe(ESessionStatus.Failed)
  })

  it('lists the jobs that are on or have a history', () => {
    const jobs = [
      jobOf({ name: 'On' }),
      jobOf({ name: 'Ran', enabled: false, lastRun: runOf() }),
      jobOf({ name: 'Never', enabled: false }),
    ]

    expect(listedFactoryJobsOf(jobs).map((job) => job.routine.name)).toEqual(['On', 'Ran'])
    expect(listedFactoryJobsOf([jobs[2] ?? jobOf()])).toHaveLength(1)
  })

  it('describes a job by its first KPI, its schedule or its pause', () => {
    const note = (job: ReturnType<typeof jobOf>) => factoryJobNoteOf({ job, now: NOW, timeZone })

    expect(note(jobOf({ kpis: [kpi] }))).toBe('CI time on a PR')
    expect(note(jobOf({ kpis: [kpi], lastRun: failedRun }))).toBe('CI time on a PR · Yesterday')
    expect(note(jobOf())).toBe('Every day at 07:00')
    expect(note(jobOf({ enabled: false }))).toBe('Paused')
  })
})

describe('runs', () => {
  it('names the state of a run', () => {
    expect(factoryRunStateOf(runOf())).toBe(EFactoryRunState.Completed)
    expect(factoryRunStateOf(failedRun)).toBe(EFactoryRunState.Failed)
    expect(factoryRunStateOf({ outcome: 'skipped-busy', state: null })).toBe(
      EFactoryRunState.Skipped,
    )
    expect(factoryRunStateOf({ outcome: 'started', state: ESessionStatus.Thinking })).toBe(
      EFactoryRunState.Running,
    )
  })

  it('merges the runs of several jobs, newest first', () => {
    const row = (runId: string, at: string) => ({
      runId,
      at,
      scheduledFor: at,
      outcome: 'started' as const,
      reason: null,
      sessionId: null,
    })
    const merged = mergedFactoryRunsOf({
      jobs: [
        { routineId: 'a', name: 'A', runs: [row('a1', '2027-01-01T07:00:00.000Z')] },
        { routineId: 'b', name: 'B', runs: [row('b1', AT)] },
      ],
      limit: 5,
    })

    expect(merged.map((entry) => [entry.jobName, entry.run.runId])).toEqual([
      ['B', 'b1'],
      ['A', 'a1'],
    ])
  })
})

describe('job schedules', () => {
  it('reads the three choices and keeps anything else as it is', () => {
    expect(jobScheduleOf('0 7 * * *')).toEqual({ frequency: EJobFrequency.Daily, time: '07:00' })
    expect(jobScheduleOf('30 9 * * 1-5')).toEqual({
      frequency: EJobFrequency.Weekdays,
      time: '09:30',
    })
    expect(jobScheduleOf('0 10 * * 1')).toEqual({ frequency: EJobFrequency.Mondays, time: '10:00' })
    expect(jobScheduleOf('0 */3 * * *').frequency).toBe(EJobFrequency.Other)
  })

  it('writes a choice back as cron', () => {
    const cron = (frequency: EJobFrequency, time: string) =>
      jobCronOf({ cron: '0 */3 * * *', frequency, time })

    expect(cron(EJobFrequency.Daily, '06:05')).toBe('5 6 * * *')
    expect(cron(EJobFrequency.Mondays, '08:00')).toBe('0 8 * * 1')
    expect(cron(EJobFrequency.Other, '')).toBe('0 */3 * * *')
    expect(cron(EJobFrequency.Daily, '')).toBe('0 */3 * * *')
  })

  it('shortens a schedule for a narrow row', () => {
    expect(jobScheduleShortOf('0 7 * * *')).toBe('Daily · 07:00')
    expect(jobScheduleShortOf('0 10 * * 1')).toBe('Mondays · 10:00')
    expect(jobScheduleShortOf('0 */3 * * *')).toBe('Every 3 hours')
  })
})

describe('the last visit', () => {
  const later = (ms: number) => NOW + ms

  it('asks for the server window on the first visit', () => {
    expect(factoryVisitOf({ stored: null, now: NOW })).toEqual({
      since: null,
      seenAt: new Date(NOW).toISOString(),
    })
  })

  it('keeps the same point during one visit and moves it on the next', () => {
    const first = factoryVisitOf({ stored: null, now: NOW })
    const again = factoryVisitOf({ stored: first, now: later(1000) })
    const next = factoryVisitOf({ stored: again, now: later(1000 + FACTORY_VISIT_GAP_MS) })

    expect(again.since).toBeNull()
    expect(next.since).toBe(again.seenAt)
  })

  it('ignores a stored value it does not know', () => {
    expect(factoryVisitFrom('{"seenAt":1}')).toBeNull()
    expect(factoryVisitFrom('nonsense')).toBeNull()
    expect(factoryVisitFrom(JSON.stringify({ since: null, seenAt: AT }))).toEqual({
      since: null,
      seenAt: AT,
    })
  })
})
