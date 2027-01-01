import { describe, expect, it } from 'bun:test'

import { EPublisher } from '@dltech/atlas-core'
import type { Routine } from '@dltech/atlas-protocol'

import type { RoutineGroup } from '../routine-groups'
import { searchRoutineGroupsOf } from '../routine-search'

const routine = (routineId: string, name: string): Routine => ({
  routineId,
  projectId: 'p1',
  name,
  prompt: 'Build the next mobile feature.',
  cron: '0 7 * * *',
  timezone: 'Europe/London',
  once: false,
  publisher: EPublisher.Operator,
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: '2026-11-11T07:00:00Z',
  lastRunAt: null,
  lastSessionId: null,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
})

const GROUPS: readonly RoutineGroup[] = [
  {
    key: 'p1',
    name: 'atlas',
    routines: [routine('a', 'Mobile: next feature'), routine('b', 'Security findings')],
  },
  { key: 'p2', name: 'comp-v2', routines: [routine('c', 'Daily security scan')] },
]

const shown = (groups: readonly RoutineGroup[]) =>
  groups.map((group) => [group.name, group.routines.map((entry) => entry.routineId)])

describe('searchRoutineGroupsOf', () => {
  it('keeps every group for a blank query', () => {
    expect(searchRoutineGroupsOf({ groups: GROUPS, query: '   ' })).toBe(GROUPS)
  })

  it('keeps the routines whose name holds the query, ignoring case', () => {
    expect(shown(searchRoutineGroupsOf({ groups: GROUPS, query: 'SECURITY' }))).toEqual([
      ['atlas', ['b']],
      ['comp-v2', ['c']],
    ])
  })

  it('keeps a whole group when its project name holds the query', () => {
    expect(shown(searchRoutineGroupsOf({ groups: GROUPS, query: 'comp' }))).toEqual([
      ['comp-v2', ['c']],
    ])
  })

  it('leaves out groups with no match', () => {
    expect(shown(searchRoutineGroupsOf({ groups: GROUPS, query: 'mobile' }))).toEqual([
      ['atlas', ['a']],
    ])
  })

  it('does not search the prompt', () => {
    expect(searchRoutineGroupsOf({ groups: GROUPS, query: 'build the next' })).toEqual([])
  })
})
