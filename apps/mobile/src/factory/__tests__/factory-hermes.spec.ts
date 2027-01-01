import {
  factoryStatusOf,
  mergedFactoryRunsOf,
  orderedFactoryProjectsOf,
} from '@dltech/atlas-client/factory'
import type { FactoryJob, FactoryProjectSummary, RoutineRunRow } from '@dltech/atlas-protocol'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

const MISSING_IN_HERMES = ['toSorted', 'toSpliced'] as const

const summaryOf = (projectId: string, factory: { enabled: boolean } | null) =>
  ({ projectId, factory }) as unknown as FactoryProjectSummary

const runAt = (runId: string, at: string) => ({ runId, at }) as unknown as RoutineRunRow

const dueAt = (nextRunAt: string) =>
  ({ nextRunAt, lastRun: null, routine: {} }) as unknown as FactoryJob

describe('factory logic on the iOS engine', () => {
  const kept = MISSING_IN_HERMES.map((name) => ({
    name,
    descriptor: Object.getOwnPropertyDescriptor(Array.prototype, name)!,
  }))

  beforeAll(() => {
    for (const { name } of kept) Reflect.deleteProperty(Array.prototype, name)
  })

  afterAll(() => {
    for (const { name, descriptor } of kept)
      Object.defineProperty(Array.prototype, name, descriptor)
  })

  it('lists the factories that are on first', () => {
    const ordered = orderedFactoryProjectsOf([
      summaryOf('new', null),
      summaryOf('on', { enabled: true }),
    ])
    expect(ordered.map(({ projectId }) => projectId)).toEqual(['on', 'new'])
  })

  it('merges the runs of the jobs, newest first', () => {
    const merged = mergedFactoryRunsOf({
      jobs: [
        { routineId: 'a', name: 'A', runs: [runAt('older', '2027-01-01T07:00:00.000Z')] },
        { routineId: 'b', name: 'B', runs: [runAt('newer', '2027-01-01T08:00:00.000Z')] },
      ],
      limit: 5,
    })
    expect(merged.map(({ run }) => run.runId)).toEqual(['newer', 'older'])
  })

  it('finds the next run of a quiet factory', () => {
    const status = factoryStatusOf({
      jobs: [dueAt('2027-01-03T07:00:00.000Z'), dueAt('2027-01-02T07:00:00.000Z')],
      decisionCount: 0,
      shippedCount: 0,
      now: Date.parse('2027-01-01T12:00:00.000Z'),
      timeZone: 'UTC',
    })
    expect(status?.description).toBe('First run: Tomorrow at 07:00.')
  })
})
