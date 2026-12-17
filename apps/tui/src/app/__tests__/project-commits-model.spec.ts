import { describe, expect, test } from 'bun:test'

import type { ProjectCommitRow } from '../session-projects-api'
import {
  commitChecksLabelOf,
  commitRowsOf,
  commitVerifiedLabelOf,
  movedCommitIndex,
} from '../project-commits-model'

const commitOf = (args: {
  sha?: string
  subject?: string
  authors?: readonly string[]
  committedAt?: string
  verified?: boolean
  checks?: ProjectCommitRow['checks']
}): ProjectCommitRow => ({
  sha: args.sha ?? 'abcdef0123456789',
  subject: args.subject ?? 'fix(control): keep digests ordered',
  authors: [...(args.authors ?? ['Dennis'])].map((name) => ({ name, avatarUrl: null })),
  committedAt: args.committedAt ?? '2026-12-15T00:00:00.000Z',
  verified: args.verified ?? true,
  checks: args.checks === undefined ? null : args.checks,
  url: `https://github.com/o/r/commit/${args.sha ?? 'abcdef0123456789'}`,
})

describe('commitRowsOf', () => {
  test('shortens the sha, joins the authors and ages the commit', () => {
    const rows = commitRowsOf({
      commits: [
        commitOf({ authors: ['Dennis', 'Tofik'], committedAt: '2026-12-15T00:00:00.000Z' }),
      ],
      now: Date.parse('2026-12-15T03:00:00.000Z'),
    })
    expect(rows[0]?.shortSha).toBe('abcdef0')
    expect(rows[0]?.authors).toBe('Dennis, Tofik')
    expect(rows[0]?.age).toBe('3h ago')
  })

  test('keeps verification and the checks state', () => {
    const rows = commitRowsOf({
      commits: [commitOf({ verified: true, checks: 'failing' })],
      now: Date.parse('2026-12-15T00:00:00.000Z'),
    })
    expect(rows[0]?.verified).toBe(true)
    expect(rows[0]?.checks).toBe('failing')
  })
})

describe('commitChecksLabelOf', () => {
  test('says nothing when the commit carries no checks', () => {
    expect(commitChecksLabelOf(null)).toBeNull()
  })

  test('names each state', () => {
    expect(commitChecksLabelOf('passing')).toBe('checks passing')
    expect(commitChecksLabelOf('failing')).toBe('checks failing')
    expect(commitChecksLabelOf('pending')).toBe('checks pending')
  })
})

describe('commitVerifiedLabelOf', () => {
  test('marks a verified commit only', () => {
    expect(commitVerifiedLabelOf(true)).toBe('verified')
    expect(commitVerifiedLabelOf(false)).toBeNull()
  })
})

describe('movedCommitIndex', () => {
  test('clamps to the list', () => {
    expect(movedCommitIndex({ index: 0, count: 2, delta: -1 })).toBe(0)
    expect(movedCommitIndex({ index: 1, count: 2, delta: 1 })).toBe(1)
    expect(movedCommitIndex({ index: 0, count: 0, delta: 1 })).toBe(0)
  })
})
