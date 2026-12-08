import { describe, expect, it } from 'bun:test'

import { moveProjectId, unreadCountsByProject, type ProjectUnreadRow } from '..'

type Row = ProjectUnreadRow & { unread: boolean; waiting: boolean }

const row = (partial: Partial<Row> & { sessionId: string }): Row => ({
  projectId: null,
  unread: true,
  waiting: false,
  ...partial,
})

const countsOf = (sessions: Row[]) =>
  Object.fromEntries(
    unreadCountsByProject({
      sessions,
      isUnread: (r) => r.unread,
      isWaitingForOperator: (r) => r.waiting,
    }),
  )

describe('unreadCountsByProject', () => {
  it('counts unread sessions per project, with null for no project', () => {
    expect(
      countsOf([
        row({ sessionId: 's1', projectId: 'p1' }),
        row({ sessionId: 's2', projectId: 'p1' }),
        row({ sessionId: 's3', projectId: 'p1', unread: false }),
        row({ sessionId: 's4' }),
      ]),
    ).toEqual({ p1: 2, null: 1 })
  })

  it('skips an unread nested teammate that does not wait for the operator', () => {
    expect(
      countsOf([
        row({ sessionId: 'root', projectId: 'p1', unread: false }),
        row({ sessionId: 'child', projectId: 'p1', spawnedBy: 'root' }),
      ]),
    ).toEqual({})
  })

  it('counts a waiting nested teammate under the project of its root spawner', () => {
    expect(
      countsOf([
        row({ sessionId: 'root', projectId: 'p1', unread: false }),
        row({ sessionId: 'child', projectId: 'p2', spawnedBy: 'root', waiting: true }),
        row({ sessionId: 'grandchild', projectId: null, spawnedBy: 'child', waiting: true }),
      ]),
    ).toEqual({ p1: 2 })
  })

  it('skips an archived session, even one that waits', () => {
    expect(
      countsOf([
        row({ sessionId: 'root', projectId: 'p1', unread: false }),
        row({
          sessionId: 'done',
          projectId: 'p1',
          spawnedBy: 'root',
          archivedAt: 'x',
          waiting: true,
        }),
        row({ sessionId: 'parked', projectId: 'p1', archivedAt: 'x' }),
      ]),
    ).toEqual({})
  })

  it('keeps a session under its own project when it is not nested or its spawner is gone', () => {
    expect(
      countsOf([
        row({ sessionId: 'root', projectId: 'p1', unread: false }),
        row({ sessionId: 'flat', projectId: 'p2', spawnedBy: 'root', nested: false }),
        row({ sessionId: 'orphan', projectId: 'p3', spawnedBy: 'missing' }),
        row({ sessionId: 'parked', projectId: 'p4', unread: false, archivedAt: 'x' }),
        row({ sessionId: 'kid', projectId: 'p5', spawnedBy: 'parked' }),
      ]),
    ).toEqual({ p2: 1, p3: 1, p5: 1 })
  })

  it('survives a spawn cycle', () => {
    expect(
      countsOf([
        row({ sessionId: 'a', projectId: 'p1', spawnedBy: 'b', waiting: true }),
        row({ sessionId: 'b', projectId: 'p1', spawnedBy: 'a', waiting: true }),
      ]),
    ).toEqual({ p1: 2 })
  })

  it('re-exports the shared project move', () => {
    expect(moveProjectId({ ids: ['a', 'b'], projectId: 'b', beforeProjectId: 'a' })).toEqual([
      'b',
      'a',
    ])
  })
})
