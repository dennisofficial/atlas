import { ESessionStatus } from '@dltech/atlas-core'
import type { FactoryRun, RoutineRunRow, SessionSummary } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { EFactoryRunState } from '../factory-jobs'
import { factoryRunDetailOf } from '../factory-run-detail'

const row = (over: Partial<RoutineRunRow> = {}): RoutineRunRow => ({
  runId: 'r1',
  scheduledFor: '2027-01-01T08:00:00.000Z',
  at: '2027-01-01T08:00:00.000Z',
  outcome: 'started',
  reason: null,
  sessionId: 's1',
  ...over,
})

const latest = (over: Partial<FactoryRun> = {}): FactoryRun => ({
  runId: 'r1',
  at: '2027-01-01T08:00:00.000Z',
  outcome: 'started',
  reason: null,
  sessionId: 's1',
  state: null,
  ...over,
})

const live = (state: ESessionStatus) =>
  [{ sessionId: 's1', status: { state } }] as unknown as readonly SessionSummary[]

describe('the state and reason of a listed run', () => {
  it('takes the state and reason the run itself carries', () => {
    const run = row({ state: ESessionStatus.Failed, reason: 'The registry timed out.' })
    expect(factoryRunDetailOf({ run, lastRun: null, sessions: [] })).toEqual({
      state: EFactoryRunState.Failed,
      reason: 'The registry timed out.',
    })
    const done = row({ state: ESessionStatus.Idle })
    expect(factoryRunDetailOf({ run: done, lastRun: null, sessions: [] }).state).toBe(
      EFactoryRunState.Completed,
    )
  })

  it('believes the live session over the run, and drops a failure it recovered from', () => {
    const run = row({ state: ESessionStatus.Failed, reason: 'The sandbox stopped.' })
    expect(
      factoryRunDetailOf({ run, lastRun: null, sessions: live(ESessionStatus.RunningTool) }),
    ).toEqual({ state: EFactoryRunState.Running, reason: null })
  })

  it('says only that it started when the run has no session state', () => {
    const run = row({ state: null })
    expect(factoryRunDetailOf({ run, lastRun: null, sessions: [] }).state).toBe(
      EFactoryRunState.Started,
    )
  })

  it('takes the latest run from the factory view, reason included', () => {
    const lastRun = latest({ state: ESessionStatus.Failed, reason: 'The registry timed out.' })
    expect(factoryRunDetailOf({ run: row(), lastRun, sessions: [] })).toEqual({
      state: EFactoryRunState.Failed,
      reason: 'The registry timed out.',
    })
  })

  it('takes an older run from the live session', () => {
    const detail = factoryRunDetailOf({
      run: row(),
      lastRun: latest({ runId: 'r2' }),
      sessions: live(ESessionStatus.RunningTool),
    })
    expect(detail.state).toBe(EFactoryRunState.Running)
  })

  it('says only that it started once nothing says how it ended', () => {
    expect(factoryRunDetailOf({ run: row(), lastRun: null, sessions: [] })).toEqual({
      state: EFactoryRunState.Started,
      reason: null,
    })
  })

  it('believes the live session over the state the view was read with', () => {
    const detail = factoryRunDetailOf({
      run: row(),
      lastRun: latest({ state: ESessionStatus.RunningTool }),
      sessions: live(ESessionStatus.Idle),
    })
    expect(detail.state).toBe(EFactoryRunState.Completed)
  })

  it('keeps the reason of a run that was skipped', () => {
    const run = row({ outcome: 'skipped', reason: 'The open work limit is full.', sessionId: null })
    expect(factoryRunDetailOf({ run, lastRun: null, sessions: [] })).toEqual({
      state: EFactoryRunState.Skipped,
      reason: 'The open work limit is full.',
    })
  })
})
