import { describe, expect, it } from 'bun:test'

import { EExecutionLocation } from '@dltech/atlas-core'

import {
  failedToList,
  loadingThreads,
  matchingThreads,
  moveSelection,
  selectedThread,
  shownGroups,
  threadAge,
  threadRows,
  withThreads,
  type ThreadsState,
} from '../threads-model'
import { listing, NOW, opened, SPAWNED, THREE } from './threads-model-fixtures'

describe('the rows a listing becomes', () => {
  it('shows a titled thread by its title and an untitled one by its id', () => {
    const rows = threadRows({ threads: THREE, activeThreadId: 'thread-a' })

    expect(rows[0]?.label).toBe('the auth overlay')
    expect(rows[0]?.titled).toBe(true)
    expect(rows[1]?.label).toBe('thread-b')
    expect(rows[1]?.titled).toBe(false)
  })

  it('marks the thread already on screen', () => {
    const rows = threadRows({ threads: THREE, activeThreadId: 'thread-c' })

    expect(rows.map((row) => row.active)).toEqual([false, false, true])
  })

  it('treats an empty title as no title', () => {
    const rows = threadRows({ threads: [listing({ id: 'bare', title: '' })], activeThreadId: '' })

    expect(rows[0]?.label).toBe('bare')
    expect(rows[0]?.titled).toBe(false)
  })

  it('leaves out a thread Atlas spawned, because the operator did not start it', () => {
    const rows = threadRows({
      threads: [...THREE, { ...listing({ id: 'child', title: 'vault audit' }), agent: SPAWNED }],
      activeThreadId: 'thread-a',
    })

    expect(rows.map((row) => row.threadId)).toEqual(['thread-a', 'thread-b', 'thread-c'])
  })

  it('still lists a child the operator has open, so the picker names where they are', () => {
    const rows = threadRows({
      threads: [...THREE, { ...listing({ id: 'child', title: 'vault audit' }), agent: SPAWNED }],
      activeThreadId: 'child',
    })

    expect(rows.map((row) => row.threadId)).toContain('child')
  })

  it('carries the worktree a thread is standing in, so the row can name the place', () => {
    const rows = threadRows({
      threads: [
        {
          ...listing({ id: 'placed', title: 'the auth overlay' }),
          worktree: { path: '/repo/.worktrees/auth', branch: 'dennis/auth' },
        },
      ],
      activeThreadId: '',
    })

    expect(rows[0]?.worktree?.branch).toBe('dennis/auth')
  })

  it('carries no worktree for a thread standing in the main tree', () => {
    const rows = threadRows({ threads: THREE, activeThreadId: '' })

    expect(rows.every((row) => row.worktree === undefined)).toBe(true)
  })

  it('carries where a thread runs, so the row can badge a cloud one', () => {
    const rows = threadRows({
      threads: [
        {
          ...listing({ id: 'cloud', title: 'the cloud thread' }),
          executionLocation: EExecutionLocation.Cloud,
        },
        listing({ id: 'local' }),
      ],
      activeThreadId: '',
    })

    expect(rows[0]?.location).toBe(EExecutionLocation.Cloud)
    expect(rows[1]?.location).toBeUndefined()
  })
})

describe('opening the picker', () => {
  it('starts on the thread already open, so enter changes nothing', () => {
    expect(selectedThread(opened())?.threadId).toBe('thread-b')
  })

  it('starts at the top when the open thread is not in the list', () => {
    expect(selectedThread(opened({ active: 'elsewhere' }))?.threadId).toBe('thread-a')
  })

  it('stamps the moment it opened, so ages do not read off a turn clock that stops when idle', () => {
    const state = withThreads({
      state: loadingThreads({ now: NOW }),
      rows: threadRows({ threads: THREE, activeThreadId: 'thread-b' }),
    })

    expect(state.openedAt).toBe(NOW)
  })

  it('is loading until the rows land', () => {
    expect(loadingThreads({ now: NOW }).loading).toBe(true)
    expect(opened().loading).toBe(false)
  })
})

describe('moving through the list', () => {
  it('walks down and back up', () => {
    const moved = moveSelection({ state: opened(), delta: 1 })

    expect(selectedThread(moved)?.threadId).toBe('thread-c')
    expect(selectedThread(moveSelection({ state: moved, delta: -1 }))?.threadId).toBe('thread-b')
  })

  it('stops at each end rather than wrapping', () => {
    const top = moveSelection({ state: opened({ active: 'thread-a' }), delta: -5 })
    const bottom = moveSelection({ state: opened(), delta: 5 })

    expect(selectedThread(top)?.threadId).toBe('thread-a')
    expect(selectedThread(bottom)?.threadId).toBe('thread-c')
  })

  it('does nothing when nothing matches', () => {
    const empty = { ...opened(), query: 'zzz' }

    expect(moveSelection({ state: empty, delta: 1 })).toBe(empty)
    expect(selectedThread(empty)).toBeUndefined()
  })
})

describe('the filter the query applies', () => {
  it('matches on the title', () => {
    const asked = { ...opened(), query: 'auth' }

    expect(matchingThreads(asked).map((row) => row.threadId)).toEqual(['thread-a'])
  })

  it('matches on the id, so an untitled thread is still reachable', () => {
    const asked = { ...opened(), query: 'thread-b' }

    expect(matchingThreads(asked).map((row) => row.threadId)).toEqual(['thread-b'])
  })

  it('ignores case', () => {
    expect(matchingThreads({ ...opened(), query: 'AUTH' }).length).toBe(1)
  })

  it('searches the flat list and hides the group headers while a query is active', () => {
    const grouped = opened()
    const state: ThreadsState = {
      ...grouped,
      rows: [...grouped.rows].reverse(),
      flatRows: grouped.rows,
      groups: [{ key: 'p', label: 'P', unreadCount: 0, rowCount: 3, firstThreadId: 'thread-c' }],
    }

    expect(matchingThreads(state).map((row) => row.threadId)).toEqual([
      'thread-c',
      'thread-b',
      'thread-a',
    ])
    expect(shownGroups(state).map((group) => group.key)).toEqual(['p'])

    const asked = { ...state, query: 'thread' }
    expect(matchingThreads(asked).map((row) => row.threadId)).toEqual([
      'thread-a',
      'thread-b',
      'thread-c',
    ])
    expect(shownGroups(asked)).toEqual([])
  })
})

describe('a listing that failed', () => {
  it('keeps the reason and stops loading', () => {
    const failed = failedToList({
      state: loadingThreads({ now: NOW }),
      reason: 'the database is locked',
    })

    expect(failed.loading).toBe(false)
    expect(failed.failure).toBe('the database is locked')
  })
})

describe('how long ago a thread was touched', () => {
  it('reads in the largest unit that still says something', () => {
    expect(threadAge({ updatedAt: new Date(NOW - 30_000).toISOString(), now: NOW })).toBe(
      'just now',
    )
    expect(threadAge({ updatedAt: new Date(NOW - 5 * 60_000).toISOString(), now: NOW })).toBe(
      '5m ago',
    )
    expect(threadAge({ updatedAt: new Date(NOW - 3 * 3_600_000).toISOString(), now: NOW })).toBe(
      '3h ago',
    )
    expect(threadAge({ updatedAt: new Date(NOW - 2 * 86_400_000).toISOString(), now: NOW })).toBe(
      '2d ago',
    )
  })

  it('falls back to a date once a week has passed', () => {
    expect(threadAge({ updatedAt: '2026-01-04T09:00:00.000Z', now: NOW })).toBe('2026-01-04')
  })

  it('says nothing for a timestamp it cannot read', () => {
    expect(threadAge({ updatedAt: 'not a date', now: NOW })).toBe('')
  })
})
