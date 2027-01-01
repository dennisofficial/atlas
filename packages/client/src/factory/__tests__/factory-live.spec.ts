import { EBacklogState, ESessionStatus } from '@dltech/atlas-core'
import type { FactoryJobRun, FactoryListOutput, SessionSummary } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  factoryDecisionsOf,
  factoryJobShippedPartialOf,
  factoryShippedPartialOf,
  withLiveProjectRuns,
} from '..'
import { AT, runOf, summaryOf } from './fixtures'

const jobRun = (over: Partial<FactoryJobRun> = {}): FactoryJobRun => ({
  ...runOf(),
  routineId: 'rt-deps',
  name: 'Dependencies',
  ...over,
})

const sessionIn = (state: ESessionStatus) =>
  [{ sessionId: 's-1', status: { state } }] as unknown as readonly SessionSummary[]

const failedJobsOf = (args: { run: FactoryJobRun; sessions: readonly SessionSummary[] }) =>
  withLiveProjectRuns({
    projects: [summaryOf({ lastRuns: [args.run] })],
    sessions: args.sessions,
  })[0]?.failedJobs

describe('the runs of the project list, matched with live sessions', () => {
  it('names a run that failed after the list was read', () => {
    const run = jobRun({ state: ESessionStatus.RunningTool })

    expect(failedJobsOf({ run, sessions: sessionIn(ESessionStatus.Failed) })).toEqual([
      { routineId: 'rt-deps', name: 'Dependencies', at: AT, reason: null, sessionId: 's-1' },
    ])
  })

  it('drops a failure the session recovered from', () => {
    const run = jobRun({ state: ESessionStatus.Failed, reason: 'The sandbox stopped.' })

    expect(failedJobsOf({ run, sessions: sessionIn(ESessionStatus.RunningTool) })).toEqual([])
  })

  it('keeps what the list said about a session it hears nothing of', () => {
    const run = jobRun({ state: ESessionStatus.Failed, reason: 'The sandbox stopped.' })

    expect(failedJobsOf({ run, sessions: [] })?.[0]?.reason).toBe('The sandbox stopped.')
  })

  it('counts a run that failed to start, which has no session', () => {
    const run = jobRun({ outcome: 'failed', sessionId: null, state: null })

    expect(failedJobsOf({ run, sessions: [] })).toHaveLength(1)
  })
})

const decisionFor = (args: { projectId: string; routineId: string; number: number }) =>
  ({
    ...args,
    projectName: 'Acme',
    state: EBacklogState.NeedsDecision,
  }) as unknown as FactoryListOutput['decisions'][number]

const listWith = (args: { waiting: number; total?: number }): FactoryListOutput => ({
  projects: [summaryOf({ decisions: args.waiting })],
  decisions: [
    decisionFor({ projectId: 'p1', routineId: 'rt-a', number: 1 }),
    decisionFor({ projectId: 'p1', routineId: 'rt-b', number: 2 }),
    decisionFor({ projectId: 'p2', routineId: 'rt-c', number: 3 }),
  ],
  decisionsTotal: args.total ?? 3,
})

const numbersOf = (entries: readonly { number: number }[]) => entries.map((entry) => entry.number)

describe('the decisions a factory page shows', () => {
  it('lists those of the project under the true count', () => {
    const shown = factoryDecisionsOf({ list: listWith({ waiting: 2 }), projectId: 'p1' })

    expect(numbersOf(shown.entries)).toEqual([1, 2])
    expect(shown.total).toBe(2)
    expect(shown.partial).toBeNull()
  })

  it('says so when more wait than were loaded', () => {
    const shown = factoryDecisionsOf({ list: listWith({ waiting: 60 }), projectId: 'p1' })

    expect(shown.total).toBe(60)
    expect(shown.partial).toBe('Showing the oldest 2 of 60. Answer some to see the rest.')
  })

  it('says where they are when none of the project loaded', () => {
    const shown = factoryDecisionsOf({ list: listWith({ waiting: 0 }), projectId: 'p3' })
    const hidden = factoryDecisionsOf({
      list: { ...listWith({ waiting: 4 }), decisions: [] },
      projectId: 'p1',
    })

    expect(shown).toEqual({ entries: [], total: 0, partial: null })
    expect(hidden.total).toBe(4)
    expect(hidden.partial).toBe(
      'Older decisions of other projects load first. Answer some under All factories to see these.',
    )
  })

  it('lists those of one job, and says when some of the project did not load', () => {
    const args = { projectId: 'p1', routineId: 'rt-a' }
    const whole = factoryDecisionsOf({ list: listWith({ waiting: 2 }), ...args })
    const cut = factoryDecisionsOf({ list: listWith({ waiting: 3 }), ...args })

    expect(numbersOf(whole.entries)).toEqual([1])
    expect(whole.total).toBe(1)
    expect(whole.partial).toBeNull()
    expect(cut.partial).toBe(
      '1 more decision of this project is not loaded. It can be of this job.',
    )
  })
})

describe('the shipped work a factory page shows', () => {
  it('says so only when the list is shorter than the total', () => {
    expect(factoryShippedPartialOf({ shown: 50, total: 72 })).toBe('These are the latest 50 of 72.')
    expect(factoryShippedPartialOf({ shown: 2, total: 2 })).toBeNull()
  })

  it('does not claim that the total of the project is the total of one job', () => {
    expect(factoryJobShippedPartialOf({ loaded: 50, total: 72 })).toBe(
      'Only the latest 50 of the 72 shipped items of this project are loaded.',
    )
    expect(factoryJobShippedPartialOf({ loaded: 2, total: 2 })).toBeNull()
  })
})
