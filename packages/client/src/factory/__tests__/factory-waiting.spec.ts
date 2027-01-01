import { ESessionStatus } from '@dltech/atlas-core'
import type { FactoryJobRun } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  ERoutineRunState,
  ROUTINE_RUN_WORD,
  routineRunStateOf,
} from '../../routines/routine-run-state'
import { EStatusKind } from '../../routines/routine-run-status'
import {
  EFactoryBadge,
  factoryProjectBadgesOf,
  factoryProjectLineOf,
  factoryStatusOf,
  isRunningFactoryJob,
  isWaitingFactoryJob,
  withLiveProjectRuns,
} from '..'
import { jobOf, NOW, runOf, summaryOf } from './fixtures'

const WAITING = [ESessionStatus.WaitingForOperator, ESessionStatus.WaitingForCredentials]

const waiting = (name: string) =>
  jobOf({ name, lastRun: runOf({ state: ESessionStatus.WaitingForOperator }) })

const failed = (name: string) => jobOf({ name, lastRun: runOf({ outcome: 'failed' }) })

const running = (name: string) =>
  jobOf({ name, lastRun: runOf({ state: ESessionStatus.RunningTool }) })

const statusOf = (jobs: readonly ReturnType<typeof jobOf>[]) =>
  factoryStatusOf({ jobs, decisionCount: 0, shippedCount: 0, now: NOW, timeZone: 'UTC' })

const jobRun = (over: Partial<FactoryJobRun> = {}): FactoryJobRun => ({
  ...runOf({ state: ESessionStatus.WaitingForOperator }),
  routineId: 'rt-deps',
  name: 'Dependencies',
  ...over,
})

const lineOf = (lastRuns: readonly FactoryJobRun[]) =>
  factoryProjectLineOf({
    summary: withLiveProjectRuns({
      projects: [summaryOf({ shipped: 2, lastRuns: [...lastRuns] })],
      sessions: [],
    })[0] as ReturnType<typeof summaryOf>,
    hasRun: true,
  })

const badgesOf = (lastRuns: readonly FactoryJobRun[]) =>
  factoryProjectBadgesOf(
    withLiveProjectRuns({
      projects: [summaryOf({ lastRuns: [...lastRuns] })],
      sessions: [],
    })[0] as ReturnType<typeof summaryOf>,
  )

const failedRun = jobRun({ routineId: 'rt-docs', name: 'Docs', outcome: 'failed', state: null })

describe('a factory run that waits for the operator', () => {
  it('is not called running', () => {
    for (const state of WAITING) {
      expect(routineRunStateOf({ outcome: 'started', state })).toBe(ERoutineRunState.Waiting)
    }
    expect(ROUTINE_RUN_WORD[ERoutineRunState.Waiting]).toBe('Waiting for you')
  })

  it('keeps a job from looking like it runs', () => {
    expect(isWaitingFactoryJob(waiting('Docs'))).toBe(true)
    expect(isRunningFactoryJob(waiting('Docs'))).toBe(false)
    expect(isWaitingFactoryJob(running('Docs'))).toBe(false)
  })

  it('heads the project page with its session', () => {
    expect(statusOf([running('Docs'), waiting('Dependencies')])).toEqual({
      kind: EStatusKind.Waiting,
      title: 'Dependencies is waiting for you',
      description: 'Its session stopped and needs you. Open it to go on.',
      routineId: 'rt-Dependencies',
      sessionId: 's-1',
    })
  })

  it('ranks below a failure', () => {
    expect(statusOf([waiting('Dependencies'), failed('Docs')])?.kind).toBe(EStatusKind.Failed)
    expect(lineOf([jobRun(), failedRun])).toBe('Docs failed')
    expect(badgesOf([jobRun(), failedRun]).map((badge) => badge.kind)).toEqual([
      EFactoryBadge.Failed,
    ])
  })

  it('names its job on the line of the project', () => {
    expect(lineOf([jobRun()])).toBe('Dependencies is waiting for you')
    expect(lineOf([jobRun(), jobRun({ routineId: 'rt-docs', name: 'Docs' })])).toBe(
      '2 jobs are waiting for you',
    )
  })

  it('never lets a project with a decision or a run that waits read as done', () => {
    const line = (over: Parameters<typeof summaryOf>[0], hasRun = true) =>
      factoryProjectLineOf({ summary: summaryOf(over), hasRun })

    expect(line({ decisions: 1 })).toBe('1 decision waiting')
    expect(line({ decisions: 3 }, false)).toBe('3 decisions waiting')
    expect(line({ decisions: 1, shipped: 2 })).toBe('2 shipped')
    expect(line({ decisions: 1, lastRuns: [jobRun()] })).toBe('Dependencies is waiting for you')
    expect(line({ decisions: 1, failedJobs: [failedRun] })).toBe('Docs failed')
  })

  it('marks the project in the sidebar', () => {
    expect(badgesOf([jobRun()])).toEqual([
      { kind: EFactoryBadge.Waiting, label: 'Waiting for you' },
    ])
  })
})
