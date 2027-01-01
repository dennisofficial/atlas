import { describe, expect, it } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'

import {
  factoryKeyOf,
  factoryListKeyOf,
  factoryRunsKeyOf,
} from '@/features/factory/data/factory-keys'
import { ROUTINES_KEY, SESSIONS_KEY } from '@/lib/cloud-keys'

import { feedRefreshOf } from '../feed-refresh'

const KEYS = [
  factoryListKeyOf(null),
  factoryKeyOf({ projectId: 'p1', since: null }),
  factoryRunsKeyOf({ projectId: 'p1', routineIds: ['r1'] }),
  ROUTINES_KEY,
  'routine-runs:r1',
  'backlog:p1:open:all:',
  'backlog-decisions',
  SESSIONS_KEY,
]

const clientOf = (): QueryClient => {
  const client = new QueryClient()
  for (const key of KEYS) client.setQueryData([key], { value: 1 })
  return client
}

const staleKeysOf = (client: QueryClient): string[] =>
  KEYS.filter((key) => client.getQueryState([key])?.isInvalidated === true)

describe('feedRefreshOf', () => {
  it('reads the factory again when the backlog of a project changes', () => {
    const client = clientOf()
    feedRefreshOf(client).onBacklogChanged('p1')
    expect(staleKeysOf(client)).toEqual([
      factoryListKeyOf(null),
      factoryKeyOf({ projectId: 'p1', since: null }),
      factoryRunsKeyOf({ projectId: 'p1', routineIds: ['r1'] }),
      'backlog:p1:open:all:',
      'backlog-decisions',
    ])
  })

  it('reads the factory, the routines and their runs again when a routine changes', () => {
    const client = clientOf()
    feedRefreshOf(client).onRoutinesChanged()
    expect(staleKeysOf(client)).toEqual([
      factoryListKeyOf(null),
      factoryKeyOf({ projectId: 'p1', since: null }),
      factoryRunsKeyOf({ projectId: 'p1', routineIds: ['r1'] }),
      ROUTINES_KEY,
      'routine-runs:r1',
    ])
  })

  it('reads the factory again when the projects change, for their names', () => {
    const client = clientOf()
    feedRefreshOf(client).onProjectsChanged()
    expect(staleKeysOf(client)).toContain(factoryListKeyOf(null))
  })
})
