import { describe, expect, it } from 'bun:test'

import type { SessionSummary } from '@dltech/atlas-protocol'

import {
  archiveAppendPage,
  archiveHasMoreOf,
  archiveLastCursorOf,
  archiveListRequestOf,
  archiveNextCursorOf,
} from '../archive-page'

const rowOf = (sessionId: string, createdAt: string): { sessionId: string; createdAt: string } => ({
  sessionId,
  createdAt,
})

const summaryOf = (sessionId: string, createdAt: string): SessionSummary => ({
  sessionId,
  projectId: 'atlas',
  title: null,
  naming: false,
  mainThreadId: 'thr',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt,
  updatedAt: createdAt,
  archivedAt: createdAt,
})

describe('archiveListRequestOf', () => {
  it('asks only for archived sessions with the given limit', () => {
    expect(archiveListRequestOf({ projectId: null, search: '', limit: 30 })).toEqual({
      archivedOnly: true,
      limit: 30,
    })
  })

  it('keeps the project, the trimmed search and the cursor', () => {
    const after = rowOf('ses_9', '2026-12-01T10:00:00.000Z')
    expect(
      archiveListRequestOf({ projectId: 'atlas', search: '  notes ', after, limit: 25 }),
    ).toEqual({
      archivedOnly: true,
      limit: 25,
      projectId: 'atlas',
      search: 'notes',
      after,
    })
  })

  it('omits an empty project and a blank search', () => {
    expect(archiveListRequestOf({ projectId: '', search: '   ', limit: 20 })).toEqual({
      archivedOnly: true,
      limit: 20,
    })
  })
})

describe('archiveLastCursorOf', () => {
  it('is the last row of the page', () => {
    expect(
      archiveLastCursorOf([
        rowOf('a', '2026-11-02T00:00:00.000Z'),
        rowOf('b', '2026-11-01T00:00:00.000Z'),
      ]),
    ).toEqual({
      sessionId: 'b',
      createdAt: '2026-11-01T00:00:00.000Z',
    })
  })

  it('is nothing for an empty page', () => {
    expect(archiveLastCursorOf([])).toBe(undefined)
  })
})

describe('archiveNextCursorOf', () => {
  it('takes the last row of a full page', () => {
    const page = [
      summaryOf('ses_0', '2026-12-01T10:00:00.000Z'),
      summaryOf('ses_1', '2026-12-02T10:00:00.000Z'),
    ]
    expect(archiveNextCursorOf({ page, limit: 2 })).toEqual({
      sessionId: 'ses_1',
      createdAt: '2026-12-02T10:00:00.000Z',
    })
  })

  it('stops paging when the page came back short', () => {
    expect(
      archiveNextCursorOf({ page: [summaryOf('ses_1', '2026-12-01T10:00:00.000Z')], limit: 2 }),
    ).toBe(undefined)
    expect(archiveNextCursorOf({ page: [], limit: 2 })).toBe(undefined)
  })
})

describe('archiveHasMoreOf', () => {
  it('a full page means there may be another', () => {
    expect(archiveHasMoreOf({ count: 20, limit: 20 })).toBe(true)
    expect(archiveHasMoreOf({ count: 4, limit: 20 })).toBe(false)
  })
})

describe('archiveAppendPage', () => {
  it('appends the next page and drops a row already held', () => {
    const items = [rowOf('a', '2026-11-03T00:00:00.000Z')]
    const page = [rowOf('a', '2026-11-03T00:00:00.000Z'), rowOf('b', '2026-11-02T00:00:00.000Z')]
    expect(archiveAppendPage({ items, page }).map((row) => row.sessionId)).toEqual(['a', 'b'])
  })

  it('keeps the same list when the page adds nothing', () => {
    const items = [rowOf('a', '2026-11-03T00:00:00.000Z')]
    expect(archiveAppendPage({ items, page: [] })).toBe(items)
  })
})
