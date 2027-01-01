import { ALL_ROUTINES, NO_ROUTINE } from '@dltech/atlas-client/backlog'
import { describe, expect, it } from 'bun:test'

import { factoryBacklogChoicesOf, factoryBacklogFilterOf } from '../project/factory-backlog-filter'

const jobs = [
  { routineId: 'health', name: 'Test health' },
  { routineId: 'simplify', name: 'Simplify' },
]

describe('the job filter of a factory backlog', () => {
  it('offers all jobs, each job and the items of no job', () => {
    expect(factoryBacklogChoicesOf(jobs)).toEqual([
      { value: ALL_ROUTINES, label: 'All jobs' },
      { value: 'health', label: 'Test health' },
      { value: 'simplify', label: 'Simplify' },
      { value: NO_ROUTINE, label: 'No job' },
    ])
  })

  it('filters nothing for all jobs', () => {
    expect(factoryBacklogFilterOf({ choice: ALL_ROUTINES, jobs })).toEqual({
      routineId: undefined,
      name: undefined,
    })
  })

  it('names the job it filters by', () => {
    expect(factoryBacklogFilterOf({ choice: 'simplify', jobs })).toEqual({
      routineId: 'simplify',
      name: 'Simplify',
    })
    expect(factoryBacklogFilterOf({ choice: NO_ROUTINE, jobs })).toEqual({
      routineId: null,
      name: 'items without a job',
    })
  })

  it('falls back to all jobs when the chosen job is gone', () => {
    expect(factoryBacklogFilterOf({ choice: 'removed', jobs })).toEqual({
      routineId: undefined,
      name: undefined,
    })
  })
})
