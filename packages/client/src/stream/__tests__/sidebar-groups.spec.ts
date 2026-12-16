import { describe, expect, it } from 'bun:test'

import { EPeerBucket, peerBucketOf } from '../session-tree'
import {
  NO_PROJECT_KEY,
  NO_PROJECT_NAME,
  sidebarGroupsOf,
  sortSidebarSessions,
  type SidebarSessionRow,
} from '../sidebar-groups'

type Row = SidebarSessionRow & { title: string }

const at = (minute: number): string => new Date(Date.UTC(2026, 11, 16, 12, minute)).toISOString()

const row = (overrides: Partial<Row> & Pick<Row, 'sessionId'>): Row => ({
  projectId: null,
  createdAt: at(0),
  title: overrides.sessionId,
  ...overrides,
})

const idsOf = (
  sessions: readonly { sessionId: string; children: readonly unknown[] }[],
): unknown[] =>
  sessions.map((session) => ({
    sessionId: session.sessionId,
    children: idsOf(
      session.children as readonly { sessionId: string; children: readonly unknown[] }[],
    ),
  }))

const project = (id: string) => ({ id, name: id.toUpperCase() })

describe('sidebarGroupsOf', () => {
  it('puts the no-project group first, then the supplied project order, including empty projects', () => {
    const groups = sidebarGroupsOf({
      projects: [project('b'), project('a')],
      sessions: [row({ sessionId: 's1', projectId: 'a' }), row({ sessionId: 's2' })],
    })
    expect(groups.map((group) => group.project?.id ?? null)).toEqual([null, 'b', 'a'])
    expect(groups[1]?.sessions).toEqual([])
    expect(groups[2]?.sessions.map((session) => session.sessionId)).toEqual(['s1'])
  })

  it('skips a session whose non-null project is unknown', () => {
    const groups = sidebarGroupsOf({
      projects: [project('a')],
      sessions: [
        row({ sessionId: 's1', projectId: 'a' }),
        row({ sessionId: 'gone', projectId: 'z' }),
      ],
    })
    expect(groups.flatMap((group) => group.sessions).map((session) => session.sessionId)).toEqual([
      's1',
    ])
  })

  it('sorts each project by creation ascending, treating an invalid timestamp as zero', () => {
    const groups = sidebarGroupsOf({
      projects: [project('a')],
      sessions: [
        row({ sessionId: 'later', projectId: 'a', createdAt: at(30) }),
        row({ sessionId: 'invalid', projectId: 'a', createdAt: 'not-a-date' }),
        row({ sessionId: 'earlier', projectId: 'a', createdAt: at(10) }),
      ],
    })
    expect(groups[1]?.sessions.map((session) => session.sessionId)).toEqual([
      'invalid',
      'earlier',
      'later',
    ])
  })

  it('nests a spawned teammate under its spawner and leaves its own createdAt sort alone', () => {
    const groups = sidebarGroupsOf({
      projects: [project('a')],
      sessions: [
        row({ sessionId: 'spawner', projectId: 'a', createdAt: at(10) }),
        row({ sessionId: 'peer', projectId: 'a', createdAt: at(20), spawnedBy: 'spawner' }),
      ],
    })
    expect(idsOf(groups[1]?.sessions ?? [])).toEqual([
      { sessionId: 'spawner', children: [{ sessionId: 'peer', children: [] }] },
    ])
  })

  it('returns active and archived roots so an adapter can partition with peerBucketOf', () => {
    const groups = sidebarGroupsOf({
      projects: [project('a')],
      sessions: [
        row({ sessionId: 'live', projectId: 'a', createdAt: at(10) }),
        row({ sessionId: 'done', projectId: 'a', createdAt: at(20), archivedAt: at(25) }),
      ],
    })
    const roots = groups[1]?.sessions ?? []
    const bucketOf = (root: (typeof roots)[number]): EPeerBucket =>
      peerBucketOf({ row: { ...root, updatedAt: root.createdAt } })
    expect(roots.filter((root) => bucketOf(root) === EPeerBucket.Active)).toHaveLength(1)
    expect(roots.filter((root) => bucketOf(root) === EPeerBucket.Archived)).toHaveLength(1)
  })

  it('exposes the shared no-project key and name', () => {
    expect(NO_PROJECT_KEY).toBe('__no-project__')
    expect(NO_PROJECT_NAME).toBe('No project')
  })
})

describe('sortSidebarSessions', () => {
  const session = (id: string, createdAt: string, pinnedAt?: string | null) => ({
    id,
    createdAt,
    pinnedAt,
  })

  it('returns a sorted copy and leaves the input untouched', () => {
    const input = [session('b', at(20)), session('a', at(10))]
    const sorted = sortSidebarSessions({
      sessions: input,
      threadOf: (item) => ({ createdAt: item.createdAt, pinnedAt: item.pinnedAt }),
    })
    expect(sorted.map((item) => item.id)).toEqual(['a', 'b'])
    expect(input.map((item) => item.id)).toEqual(['b', 'a'])
  })

  it('keeps the legacy pinned metadata ahead of creation order', () => {
    const sorted = sortSidebarSessions({
      sessions: [
        session('newer', at(30)),
        session('pinned-late', at(20), at(21)),
        session('pinned-early', at(10), at(11)),
      ],
      threadOf: (item) => ({ createdAt: item.createdAt, pinnedAt: item.pinnedAt }),
    })
    expect(sorted.map((item) => item.id)).toEqual(['pinned-early', 'pinned-late', 'newer'])
  })

  it('sorts by creation ascending when no row carries a pin', () => {
    const sorted = sortSidebarSessions({
      sessions: [session('c', at(30)), session('a', at(10)), session('b', at(20))],
      threadOf: (item) => ({ createdAt: item.createdAt }),
    })
    expect(sorted.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })
})
