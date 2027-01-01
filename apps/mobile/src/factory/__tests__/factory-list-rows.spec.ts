import { ESessionStatus } from '@dltech/atlas-core'
import type { FactoryProjectSummary, SessionSummary } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { factoryProjectRowsOf } from '../list/factory-list-rows'

const summary: FactoryProjectSummary = {
  projectId: 'p1',
  projectName: 'Harbor',
  factory: { enabled: true },
  shipped: 0,
  inReview: 0,
  decisions: 0,
  nextRunAt: '2027-01-02T07:00:00.000Z',
  failedJobs: [],
  lastRuns: [
    {
      routineId: 'rt-deps',
      name: 'Dependencies',
      runId: 'run-1',
      at: '2027-01-01T08:00:00.000Z',
      outcome: 'started',
      reason: null,
      sessionId: 's-1',
      state: ESessionStatus.RunningTool,
    },
  ],
}

const sessionIn = (state: ESessionStatus) =>
  [{ sessionId: 's-1', status: { state } }] as unknown as readonly SessionSummary[]

const rowOf = (sessions: readonly SessionSummary[]) =>
  factoryProjectRowsOf({
    projects: [summary],
    routines: [],
    sessions,
    now: Date.parse('2027-01-01T12:00:00.000Z'),
    timeZone: 'UTC',
  })[0]

describe('the rows of the factory list', () => {
  it('marks a run that failed after the list was read', () => {
    const row = rowOf(sessionIn(ESessionStatus.Failed))

    expect(row?.alerting).toBe(true)
    expect(row?.line).toBe('Dependencies failed')
    expect(row?.label).toContain('Dependencies failed')
  })

  it('does not mark a run that works', () => {
    expect(rowOf([])?.alerting).toBe(false)
  })
})
