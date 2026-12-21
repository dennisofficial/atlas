import { describe, expect, test } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'
import type { StreamSessionRow } from '@dltech/atlas-protocol'

import { NO_PROJECT_KEY, NO_PROJECT_NAME } from '@dltech/atlas-client/stream'

import { sessionListingOf } from '../session-groups'

const rowOf = (args: {
  sessionId: string
  projectId: string | null
  updatedAt: string
  spawnedBy?: string
  unread?: boolean
  waiting?: boolean
}): StreamSessionRow => ({
  sessionId: args.sessionId,
  projectId: args.projectId,
  title: args.sessionId,
  naming: false,
  mainThreadId: 'thread-1',
  createdAt: args.updatedAt,
  updatedAt: args.updatedAt,
  archivedAt: null,
  model: { ref: 'claude-sonnet-4-5', effort: 'high', fast: false },
  status: {
    state: args.waiting === true ? ESessionStatus.WaitingForOperator : ESessionStatus.Idle,
  },
  lastAssistantSeq: 5,
  readSeq: args.unread === true ? 1 : 5,
  ...(args.spawnedBy === undefined ? {} : { spawnedBy: args.spawnedBy }),
})

const PROJECTS = [
  { id: 'beta', name: 'Beta', repos: ['acme/beta'] },
  { id: 'alpha', name: 'Alpha', repos: [] },
  { id: 'empty', name: 'Empty', repos: [] },
]

const ROWS = [
  rowOf({ sessionId: 'a-old', projectId: 'alpha', updatedAt: '2026-11-01T00:00:00.000Z' }),
  rowOf({ sessionId: 'loose', projectId: null, updatedAt: '2026-11-05T00:00:00.000Z' }),
  rowOf({
    sessionId: 'a-new',
    projectId: 'alpha',
    updatedAt: '2026-11-03T00:00:00.000Z',
    unread: true,
  }),
  rowOf({ sessionId: 'b-one', projectId: 'beta', updatedAt: '2026-11-02T00:00:00.000Z' }),
  rowOf({
    sessionId: 'b-child',
    projectId: 'beta',
    updatedAt: '2026-11-04T00:00:00.000Z',
    spawnedBy: 'b-one',
    unread: true,
    waiting: true,
  }),
]

const NOW = 1_800_000_000_000

describe('sessionListingOf', () => {
  test('groups sessions under projects in API order, oldest first, no project first', () => {
    const listing = sessionListingOf({ rows: ROWS, projects: PROJECTS, now: NOW })

    expect(listing.rows.map((row) => row.threadId)).toEqual(['loose', 'b-one', 'a-old', 'a-new'])
    expect(listing.groups?.map((group) => [group.label, group.firstThreadId])).toEqual([
      [NO_PROJECT_NAME, 'loose'],
      ['Beta', 'b-one'],
      ['Alpha', 'a-old'],
    ])
    expect(listing.shownProjectIds).toEqual(['beta', 'alpha'])
  })

  test('drops empty projects and counts rows and unread sessions, waiting children included', () => {
    const listing = sessionListingOf({ rows: ROWS, projects: PROJECTS, now: NOW })

    expect(listing.groups?.map((group) => [group.key, group.rowCount, group.unreadCount])).toEqual([
      [NO_PROJECT_KEY, 1, 0],
      ['beta', 1, 1],
      ['alpha', 2, 1],
    ])
  })

  test('leaves out an unread child that does not wait for the operator', () => {
    const rows = [
      rowOf({ sessionId: 'root', projectId: 'beta', updatedAt: '2026-11-02T00:00:00.000Z' }),
      rowOf({
        sessionId: 'child',
        projectId: 'beta',
        updatedAt: '2026-11-04T00:00:00.000Z',
        spawnedBy: 'root',
        unread: true,
      }),
    ]
    const listing = sessionListingOf({ rows, projects: PROJECTS, now: NOW })

    expect(listing.groups?.map((group) => [group.key, group.unreadCount])).toEqual([['beta', 0]])
  })

  test('files a session of an unknown project under no project', () => {
    const listing = sessionListingOf({
      rows: [
        rowOf({ sessionId: 'gone', projectId: 'gone', updatedAt: '2026-11-01T00:00:00.000Z' }),
      ],
      projects: PROJECTS,
      now: NOW,
    })

    expect(listing.groups?.map((group) => group.label)).toEqual([NO_PROJECT_NAME])
    expect(listing.projectOf.get('gone')).toBeNull()
  })

  test('stays flat and newest first until the projects are known', () => {
    const listing = sessionListingOf({ rows: ROWS, projects: null, now: NOW })

    expect(listing.groups).toBeUndefined()
    expect(listing.rows.map((row) => row.threadId)).toEqual(['loose', 'a-new', 'b-one', 'a-old'])
  })

  test('keeps a flat newest-first list beside the grouped one for search', () => {
    const listing = sessionListingOf({ rows: ROWS, projects: PROJECTS, now: NOW })

    expect(listing.flatRows.map((row) => row.threadId)).toEqual([
      'loose',
      'a-new',
      'b-one',
      'a-old',
    ])
  })
})
