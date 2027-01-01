import { EPublisher, ESessionStatus } from '@dltech/atlas-core'
import type {
  BacklogItemSummary,
  Routine,
  RoutineRunRow,
  SessionSummary,
} from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { EStatusKind } from '../routine-run-status'
import {
  routineFactsOf,
  routineHeadlineOf,
  routinePageStatusOf,
  routineShippedOf,
  standingRunOf,
} from '../routine-page'

const NOW = Date.parse('2027-01-01T09:02:00.000Z')
const AT = '2027-01-01T09:00:00.000Z'

const routineOf = (over: Partial<Routine> = {}): Routine => ({
  routineId: 'rt-1',
  projectId: 'p1',
  name: 'Nightly triage',
  prompt: 'Sort the new issues.',
  cron: '0 9 * * *',
  timezone: 'UTC',
  once: false,
  publisher: EPublisher.Operator,
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: '2027-01-02T09:00:00.000Z',
  lastRunAt: AT,
  lastSessionId: 's-1',
  createdAt: AT,
  updatedAt: AT,
  kpis: [],
  ...over,
})

const runOf = (over: Partial<RoutineRunRow> = {}): RoutineRunRow => ({
  runId: 'run-1',
  scheduledFor: AT,
  at: AT,
  outcome: 'started',
  reason: null,
  sessionId: 's-1',
  state: ESessionStatus.Idle,
  ...over,
})

const sessionsIn = (state: ESessionStatus) =>
  [{ sessionId: 's-1', status: { state } }] as unknown as readonly SessionSummary[]

const statusOf = (args: {
  routine?: Partial<Routine>
  runs?: readonly RoutineRunRow[]
  sessions?: readonly SessionSummary[]
}) =>
  routinePageStatusOf({
    routine: routineOf(args.routine),
    runs: args.runs ?? [runOf()],
    sessions: args.sessions ?? [],
    now: NOW,
  })

describe('standingRunOf', () => {
  it('skips the runs that never started a session', () => {
    const held = runOf({ runId: 'held' })
    const runs = [
      runOf({ runId: 'busy', outcome: 'skipped-busy', sessionId: null }),
      runOf({ runId: 'off', outcome: 'skipped', sessionId: null }),
      held,
    ]

    expect(standingRunOf({ routine: routineOf(), runs })).toBe(held)
  })

  it('falls back to the last session when every listed run was skipped', () => {
    const runs = [runOf({ outcome: 'skipped-busy', sessionId: null })]

    expect(standingRunOf({ routine: routineOf(), runs })).toMatchObject({
      outcome: 'started',
      sessionId: 's-1',
      at: AT,
    })
  })

  it('has nothing to stand on before a first run', () => {
    const routine = routineOf({ lastRunAt: null, lastSessionId: null })

    expect(standingRunOf({ routine, runs: [] })).toBeNull()
  })
})

describe('routinePageStatusOf', () => {
  it('says nothing about a routine whose last run ended well', () => {
    expect(statusOf({})).toBeNull()
  })

  it('shows the reason of a failed run', () => {
    const status = statusOf({
      runs: [runOf({ state: ESessionStatus.Failed, reason: 'The registry timed out.' })],
    })

    expect(status).toEqual({
      kind: EStatusKind.Failed,
      title: 'Nightly triage failed at 09:00',
      description: 'The registry timed out.',
      routineId: 'rt-1',
      sessionId: 's-1',
    })
  })

  it('reads a run that waits for the operator from the pushed session', () => {
    const status = statusOf({ sessions: sessionsIn(ESessionStatus.WaitingForOperator) })

    expect(status?.kind).toBe(EStatusKind.Waiting)
    expect(status?.title).toBe('Nightly triage is waiting for you')
    expect(status?.sessionId).toBe('s-1')
  })

  it('still waits after a later run was skipped as busy', () => {
    const status = statusOf({
      runs: [
        runOf({ runId: 'busy', outcome: 'skipped-busy', sessionId: null, state: null }),
        runOf({ state: ESessionStatus.WaitingForOperator }),
      ],
    })

    expect(status?.kind).toBe(EStatusKind.Waiting)
  })

  it('says when a running run started', () => {
    const status = statusOf({ sessions: sessionsIn(ESessionStatus.RunningTool) })

    expect(status?.kind).toBe(EStatusKind.Running)
    expect(status?.description).toBe('Started 09:00, 2m ago. Your schedule hasn’t changed.')
  })

  it('says a routine is paused', () => {
    const status = statusOf({ routine: { enabled: false } })

    expect(status).toMatchObject({
      kind: EStatusKind.Paused,
      title: 'Routine is paused',
      routineId: 'rt-1',
      sessionId: null,
    })
  })

  it('puts a failure before the pause', () => {
    const status = statusOf({
      routine: { enabled: false },
      runs: [runOf({ outcome: 'failed', state: null })],
    })

    expect(status?.kind).toBe(EStatusKind.Failed)
  })

  it('says a one-time routine is finished', () => {
    const status = statusOf({ routine: { once: true, enabled: false, nextRunAt: AT } })

    expect(status).toMatchObject({
      kind: EStatusKind.Finished,
      title: 'This one-time routine is finished',
      description: 'Edit its schedule to run it again.',
    })
  })
})

describe('routineHeadlineOf', () => {
  it('writes the schedule with the city of its time zone', () => {
    const routine = routineOf({ timezone: 'Europe/London' })

    expect(routineHeadlineOf({ routine, now: NOW })).toBe('Every day at 09:00 · London')
  })

  it('names the day of a one-time routine', () => {
    const routine = routineOf({ once: true, nextRunAt: '2027-01-02T09:00:00.000Z' })

    expect(routineHeadlineOf({ routine, now: NOW })).toBe('Once, tomorrow at 09:00 · UTC')
  })

  it('keeps the capital of a weekday in the middle of the line', () => {
    const routine = routineOf({ once: true, nextRunAt: '2027-01-04T09:00:00.000Z' })

    expect(routineHeadlineOf({ routine, now: NOW })).toBe('Once, Monday at 09:00 · UTC')
  })

  it('leads with the pause', () => {
    const routine = routineOf({ enabled: false })

    expect(routineHeadlineOf({ routine, now: NOW })).toBe('Paused · Every day at 09:00 · UTC')
  })
})

describe('routineShippedOf', () => {
  const item = (number: number, closedAt: string | null) =>
    ({ projectId: 'p1', number, closedAt }) as unknown as BacklogItemSummary

  const recent = item(1, '2026-12-31T09:00:00.000Z')
  const old = item(2, '2026-12-20T09:00:00.000Z')

  it('lists the last seven days on a first visit', () => {
    const shipped = routineShippedOf({ items: [recent, old], total: 2, since: null, now: NOW })

    expect(shipped).toEqual({ title: 'Shipped in the last 7 days', items: [recent], note: null })
  })

  it('lists what shipped since the last visit', () => {
    const since = '2026-12-31T12:00:00.000Z'
    const shipped = routineShippedOf({ items: [recent, old], total: 2, since, now: NOW })

    expect(shipped).toEqual({ title: 'Shipped since your last visit', items: [], note: null })
  })

  it('says when more shipped than was loaded', () => {
    const shipped = routineShippedOf({ items: [recent], total: 4, since: null, now: NOW })

    expect(shipped.note).toBe('Only the latest 1 of 4 shipped items are loaded.')
  })
})

describe('routineFactsOf', () => {
  const factsOf = (over: Partial<Routine> = {}) =>
    routineFactsOf({
      routine: routineOf(over),
      projectName: 'Acme',
      models: [{ id: 'anthropic/claude-opus', label: 'Opus' }],
      now: NOW,
    }).map((fact) => [fact.label, fact.value])

  it('keeps every fact of the routine', () => {
    const facts = factsOf({
      timezone: 'Europe/London',
      model: 'anthropic/claude-opus',
      effort: 'high',
      publisher: EPublisher.AtlasBot,
    })

    expect(facts).toEqual([
      ['Schedule', 'Every day at 09:00 · Europe/London'],
      ['Next run', 'Sat 2 Jan, 09:00 · in 24h'],
      ['Project', 'Acme'],
      ['Publishes as', 'Atlas bot'],
      ['Model', 'Opus · high effort'],
    ])
  })

  it('names the day of a one-time schedule in the middle of the line', () => {
    const schedule = factsOf({ once: true, nextRunAt: '2027-01-02T09:00:00.000Z' })[0]

    expect(schedule).toEqual(['Schedule', 'Once, tomorrow · 09:00 · UTC'])
  })

  it('has no next run once it is finished or paused', () => {
    expect(factsOf({ once: true, enabled: false, nextRunAt: AT })[1]).toEqual(['Next run', 'None'])
    expect(factsOf({ enabled: false })[1]).toEqual(['Next run', 'None while paused'])
  })
})
