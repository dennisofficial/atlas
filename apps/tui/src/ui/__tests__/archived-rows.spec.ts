import { describe, expect, test } from 'bun:test'

import type { SessionSummary } from '@dltech/atlas-protocol'

import { archivedRowsOf } from '../archived-rows'

const summaryOf = (args: {
  sessionId: string
  title?: string | null
  excerpt?: string
  projectId?: string | null
  sandboxRemoved?: boolean
}): SessionSummary => ({
  sessionId: args.sessionId,
  projectId: args.projectId ?? null,
  title: args.title ?? null,
  naming: false,
  mainThreadId: 'thread-1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-02T00:00:00.000Z',
  archivedAt: '2026-11-03T00:00:00.000Z',
  model: { ref: 'claude-sonnet-4-5', effort: 'high', fast: false },
  ...(args.excerpt === undefined ? {} : { excerpt: args.excerpt }),
  ...(args.sandboxRemoved === undefined ? {} : { sandboxRemoved: args.sandboxRemoved }),
})

describe('archivedRowsOf', () => {
  test('falls back to the session id when the title is blank', () => {
    const rows = archivedRowsOf([summaryOf({ sessionId: 'sess-1', title: '   ' })])
    expect(rows[0]?.label).toBe('sess-1')
    expect(rows[0]?.titled).toBe(false)
  })

  test('keeps the title when there is one', () => {
    const rows = archivedRowsOf([summaryOf({ sessionId: 'sess-1', title: 'archived one' })])
    expect(rows[0]?.label).toBe('archived one')
    expect(rows[0]?.titled).toBe(true)
  })

  test('collapses whitespace in the excerpt and drops an empty one', () => {
    const rows = archivedRowsOf([
      summaryOf({ sessionId: 'a', excerpt: '  first\n\nmessage  here ' }),
      summaryOf({ sessionId: 'b', excerpt: '   ' }),
      summaryOf({ sessionId: 'c' }),
    ])
    expect(rows[0]?.excerpt).toBe('first message here')
    expect(rows[1]?.excerpt).toBeNull()
    expect(rows[2]?.excerpt).toBeNull()
  })

  test('shortens a long excerpt', () => {
    const rows = archivedRowsOf([summaryOf({ sessionId: 'a', excerpt: 'x'.repeat(200) })])
    expect(rows[0]?.excerpt?.length).toBe(96)
    expect(rows[0]?.excerpt?.endsWith('…')).toBe(true)
  })

  test('marks a removed sandbox and keeps the project', () => {
    const rows = archivedRowsOf([
      summaryOf({ sessionId: 'a', projectId: 'proj-1', sandboxRemoved: true }),
      summaryOf({ sessionId: 'b' }),
    ])
    expect(rows[0]?.sandboxRemoved).toBe(true)
    expect(rows[0]?.projectId).toBe('proj-1')
    expect(rows[1]?.sandboxRemoved).toBe(false)
  })
})
