import type { SessionSummary } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  ARCHIVE_EMPTY,
  ARCHIVE_FAILED,
  ARCHIVE_NO_MATCH,
  ARCHIVE_PAGE_SIZE,
  appendArchivePage,
  archiveListInputOf,
  archiveStatusOf,
  nextArchiveCursorOf,
  withoutArchiveSession,
} from '../archive-query'

const summaryOf = (overrides: Partial<SessionSummary> & { sessionId: string }): SessionSummary => ({
  projectId: 'atlas',
  title: null,
  naming: false,
  mainThreadId: 'thr',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T11:00:00.000Z',
  archivedAt: '2026-12-02T10:00:00.000Z',
  ...overrides,
})

describe('archiveListInputOf', () => {
  it('asks only for archived sessions on the first page', () => {
    expect(archiveListInputOf({ projectId: null, search: '' })).toEqual({
      archivedOnly: true,
      limit: ARCHIVE_PAGE_SIZE,
    })
  })

  it('scopes to a project and trims the search', () => {
    expect(archiveListInputOf({ projectId: 'atlas', search: '  notes ' })).toEqual({
      archivedOnly: true,
      limit: ARCHIVE_PAGE_SIZE,
      projectId: 'atlas',
      search: 'notes',
    })
  })

  it('carries the cursor of the page before it', () => {
    const after = { sessionId: 'ses_9', createdAt: '2026-12-01T10:00:00.000Z' }
    expect(archiveListInputOf({ projectId: null, search: '', after })).toMatchObject({ after })
  })
})

describe('nextArchiveCursorOf', () => {
  it('takes the last row of a full page as the next cursor', () => {
    const page = Array.from({ length: 2 }, (_, index) =>
      summaryOf({ sessionId: `ses_${index}`, createdAt: `2026-12-0${index + 1}T10:00:00.000Z` }),
    )
    expect(nextArchiveCursorOf({ page, limit: 2 })).toEqual({
      sessionId: 'ses_1',
      createdAt: '2026-12-02T10:00:00.000Z',
    })
  })

  it('stops paging when the page came back short', () => {
    expect(nextArchiveCursorOf({ page: [summaryOf({ sessionId: 'ses_1' })], limit: 2 })).toBe(
      undefined,
    )
    expect(nextArchiveCursorOf({ page: [], limit: 2 })).toBe(undefined)
  })
})

describe('appendArchivePage', () => {
  it('appends the next page and drops a row the previous page already held', () => {
    const sessions = [summaryOf({ sessionId: 'ses_1' })]
    const page = [summaryOf({ sessionId: 'ses_1' }), summaryOf({ sessionId: 'ses_2' })]
    expect(appendArchivePage({ sessions, page }).map((row) => row.sessionId)).toEqual([
      'ses_1',
      'ses_2',
    ])
  })

  it('keeps the same list when the page adds nothing', () => {
    const sessions = [summaryOf({ sessionId: 'ses_1' })]
    expect(appendArchivePage({ sessions, page: [] })).toBe(sessions)
  })
})

describe('withoutArchiveSession', () => {
  it('drops the restored session so the list stops offering it', () => {
    const sessions = [summaryOf({ sessionId: 'ses_1' }), summaryOf({ sessionId: 'ses_2' })]
    expect(
      withoutArchiveSession({ sessions, sessionId: 'ses_1' }).map((row) => row.sessionId),
    ).toEqual(['ses_2'])
  })
})

describe('archiveStatusOf', () => {
  it('reports the empty archive and the empty search apart', () => {
    expect(archiveStatusOf({ loaded: true, failed: false, searching: false, count: 0 })).toBe(
      ARCHIVE_EMPTY,
    )
    expect(archiveStatusOf({ loaded: true, failed: false, searching: true, count: 0 })).toBe(
      ARCHIVE_NO_MATCH,
    )
  })

  it('says nothing while loading or when rows are shown', () => {
    expect(archiveStatusOf({ loaded: false, failed: false, searching: false, count: 0 })).toBe(null)
    expect(archiveStatusOf({ loaded: true, failed: false, searching: false, count: 3 })).toBe(null)
  })

  it('reports a failed load', () => {
    expect(archiveStatusOf({ loaded: true, failed: true, searching: false, count: 0 })).toBe(
      ARCHIVE_FAILED,
    )
  })
})
