import type { SessionSummary } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  archiveExcerptOf,
  archiveMetaOf,
  archiveTitleOf,
  ARCHIVE_UNTITLED,
} from '../archive-row-model'
import {
  archivedBannerNoteOf,
  RESTORED_FRESH_NOTICE,
  RESTORED_NOTICE,
  SANDBOX_REMOVED_NOTICE,
} from '../../thread/session/archived-notice'
import { archivedHrefOf } from '../archive-route'
import { resolveSessionSummary } from '../../thread/session/resolve-session-summary'

const NOW = Date.parse('2026-12-15T12:00:00.000Z')

const summaryOf = (overrides: Partial<SessionSummary> & { sessionId: string }): SessionSummary => ({
  projectId: 'atlas',
  title: 'Weekly release notes',
  naming: false,
  mainThreadId: 'thr',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: '2026-12-14T20:00:00.000Z',
  updatedAt: '2026-12-14T21:00:00.000Z',
  archivedAt: '2026-12-01T09:15:00.000Z',
  ...overrides,
})

describe('archiveTitleOf', () => {
  it('names an untitled archived session', () => {
    expect(archiveTitleOf(summaryOf({ sessionId: 'ses_1', title: null }))).toBe(ARCHIVE_UNTITLED)
    expect(archiveTitleOf(summaryOf({ sessionId: 'ses_1', title: '  ' }))).toBe(ARCHIVE_UNTITLED)
  })

  it('keeps the title the session was archived with', () => {
    expect(archiveTitleOf(summaryOf({ sessionId: 'ses_1' }))).toBe('Weekly release notes')
  })
})

describe('archiveMetaOf', () => {
  it('puts the project before the age', () => {
    expect(
      archiveMetaOf({
        summary: summaryOf({ sessionId: 'ses_1' }),
        projectName: 'atlas',
        now: NOW,
      }),
    ).toContain('atlas, archived')
  })

  it('leaves the project out when the project is not known', () => {
    const meta = archiveMetaOf({
      summary: summaryOf({ sessionId: 'ses_1' }),
      projectName: null,
      now: NOW,
    })
    expect(meta.startsWith('archived ')).toBe(true)
  })
})

describe('archiveExcerptOf', () => {
  it('shows the first message as the excerpt', () => {
    expect(archiveExcerptOf(summaryOf({ sessionId: 'ses_1', excerpt: 'write the notes' }))).toBe(
      'write the notes',
    )
  })

  it('shows no excerpt when the server sent none', () => {
    expect(archiveExcerptOf(summaryOf({ sessionId: 'ses_1' }))).toBe(null)
  })
})

describe('archivedBannerNoteOf', () => {
  it('explains a fresh sandbox when the old one is gone', () => {
    expect(archivedBannerNoteOf({ restored: false, sandboxRemoved: true })).toBe(
      SANDBOX_REMOVED_NOTICE,
    )
  })

  it('says the chat was read only when the sandbox is still there', () => {
    expect(archivedBannerNoteOf({ restored: false, sandboxRemoved: false })).not.toContain(
      'fresh sandbox',
    )
  })

  it('promises a fresh sandbox after a restore only when the old one is gone', () => {
    expect(archivedBannerNoteOf({ restored: true, sandboxRemoved: true })).toBe(
      RESTORED_FRESH_NOTICE,
    )
    expect(archivedBannerNoteOf({ restored: true, sandboxRemoved: false })).toBe(RESTORED_NOTICE)
    expect(RESTORED_NOTICE).not.toContain('fresh sandbox')
  })
})

describe('archivedHrefOf', () => {
  it('opens the global archive with no project', () => {
    expect(archivedHrefOf({})).toEqual({ pathname: '/archived', params: {} })
  })

  it('carries the project and its name for a project-scoped archive', () => {
    expect(archivedHrefOf({ projectId: 'atlas', projectName: 'atlas' })).toEqual({
      pathname: '/archived',
      params: { projectId: 'atlas', projectName: 'atlas' },
    })
  })
})

describe('resolveSessionSummary', () => {
  it('asks the server for one session that the feed no longer carries', async () => {
    const asked: { sessionId: string }[] = []
    const found = await resolveSessionSummary({
      api: {
        sessions: {
          list: {
            query: async (input) => {
              asked.push(input)
              return { sessions: [summaryOf({ sessionId: input.sessionId })] }
            },
          },
        },
      },
      sessionId: 'ses_archived',
    })
    expect(asked).toEqual([{ sessionId: 'ses_archived' }])
    expect(found?.archivedAt).toBe('2026-12-01T09:15:00.000Z')
  })

  it('resolves nothing when the server knows no such session', async () => {
    const found = await resolveSessionSummary({
      api: { sessions: { list: { query: async () => ({ sessions: [] }) } } },
      sessionId: 'ses_missing',
    })
    expect(found).toBe(undefined)
  })
})
