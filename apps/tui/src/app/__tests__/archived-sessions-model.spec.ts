import { describe, expect, test } from 'bun:test'

import type { ArchivedRow } from '../../ui/archived-rows'
import {
  appendedArchivedOf,
  archivedRequestOf,
  hasMoreOf,
  movedArchivedIndex,
  nextCursorOf,
} from '../archived-sessions-model'

const rowOf = (sessionId: string, createdAt: string): ArchivedRow => ({
  sessionId,
  label: sessionId,
  titled: false,
  excerpt: null,
  projectId: null,
  createdAt,
  updatedAt: createdAt,
  sandboxRemoved: false,
})

describe('archivedRequestOf', () => {
  test('asks for archived sessions only, newest first, with a page limit', () => {
    expect(archivedRequestOf({ search: '  ', projectId: null, cursor: null })).toEqual({
      archivedOnly: true,
      limit: 20,
    })
  })

  test('carries the project, the trimmed search and the cursor', () => {
    expect(
      archivedRequestOf({
        search: '  rotate keys ',
        projectId: 'proj-1',
        cursor: { sessionId: 'sess-9', createdAt: '2026-11-01T00:00:00.000Z' },
        limit: 50,
      }),
    ).toEqual({
      archivedOnly: true,
      projectId: 'proj-1',
      search: 'rotate keys',
      after: { sessionId: 'sess-9', createdAt: '2026-11-01T00:00:00.000Z' },
      limit: 50,
    })
  })
})

describe('nextCursorOf', () => {
  test('is the last returned row', () => {
    const cursor = nextCursorOf([
      rowOf('a', '2026-11-02T00:00:00.000Z'),
      rowOf('b', '2026-11-01T00:00:00.000Z'),
    ])
    expect(cursor).toEqual({ sessionId: 'b', createdAt: '2026-11-01T00:00:00.000Z' })
  })

  test('is nothing for an empty page', () => {
    expect(nextCursorOf([])).toBeNull()
  })
})

describe('hasMoreOf', () => {
  test('a full page means there may be another', () => {
    expect(hasMoreOf({ count: 20, limit: 20 })).toBe(true)
  })

  test('a short page is the end', () => {
    expect(hasMoreOf({ count: 4, limit: 20 })).toBe(false)
  })
})

describe('appendedArchivedOf', () => {
  test('keeps the order and drops a row already held', () => {
    const held = [rowOf('a', '2026-11-03T00:00:00.000Z'), rowOf('b', '2026-11-02T00:00:00.000Z')]
    const page = [rowOf('b', '2026-11-02T00:00:00.000Z'), rowOf('c', '2026-11-01T00:00:00.000Z')]
    expect(appendedArchivedOf(held, page).map((row) => row.sessionId)).toEqual(['a', 'b', 'c'])
  })
})

describe('movedArchivedIndex', () => {
  test('clamps to the list', () => {
    expect(movedArchivedIndex({ index: 0, count: 3, delta: -1 })).toBe(0)
    expect(movedArchivedIndex({ index: 2, count: 3, delta: 1 })).toBe(2)
    expect(movedArchivedIndex({ index: 0, count: 0, delta: 1 })).toBe(0)
  })
})
