import { describe, expect, it } from 'bun:test'

import type { ProjectCommit } from '@dltech/atlas-wire/web'

import {
  ALL_COMMITS_LABEL,
  authorsLabelOf,
  checksLabelOf,
  commitMetaOf,
  COMMITS_FAILED,
  commitsStatusOf,
  NO_COMMITS,
  shortShaOf,
} from '../recent-commits-model'

const NOW = Date.parse('2026-12-15T12:00:00.000Z')

const commitOf = (overrides: Partial<ProjectCommit> = {}): ProjectCommit => ({
  sha: '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d',
  subject: 'fix(web): tidy the release panel',
  authors: [{ name: 'A. Maintainer', avatarUrl: null }],
  committedAt: '2026-12-15T11:00:00.000Z',
  verified: true,
  checks: 'passing',
  url: 'https://github.example.test/atlas/commit/1a2b3c4',
  ...overrides,
})

describe('shortShaOf', () => {
  it('shortens the sha to what a person reads', () => {
    expect(shortShaOf(commitOf())).toBe('1a2b3c4')
  })
})

describe('authorsLabelOf', () => {
  it('lists every author of the commit', () => {
    expect(
      authorsLabelOf(
        commitOf({
          authors: [
            { name: 'A. Maintainer', avatarUrl: null },
            { name: 'B. Maintainer', avatarUrl: null },
          ],
        }),
      ),
    ).toBe('A. Maintainer, B. Maintainer')
  })

  it('names an unknown author rather than showing nothing', () => {
    expect(authorsLabelOf(commitOf({ authors: [] }))).toBe('Unknown author')
  })
})

describe('checksLabelOf', () => {
  it('names the check state in lowercase and leaves an absent one out', () => {
    expect(checksLabelOf('failing')).toBe('checks failing')
    expect(checksLabelOf(null)).toBe(null)
  })
})

describe('commitMetaOf', () => {
  it('carries the sha, authors, age, verified mark and checks', () => {
    const meta = commitMetaOf({ commit: commitOf(), now: NOW })
    expect(meta).toContain('1a2b3c4')
    expect(meta).toContain('A. Maintainer')
    expect(meta).toContain('verified')
    expect(meta).toContain('checks passing')
  })

  it('leaves out the verified mark and checks the commit does not have', () => {
    const meta = commitMetaOf({
      commit: commitOf({ verified: false, checks: null }),
      now: NOW,
    })
    expect(meta).not.toContain('verified')
    expect(meta).not.toContain('checks')
  })
})

describe('commitsStatusOf', () => {
  it('reports no commits, a failed load, and nothing while loading or with rows', () => {
    expect(commitsStatusOf({ loaded: true, failed: false, count: 0 })).toBe(NO_COMMITS)
    expect(commitsStatusOf({ loaded: true, failed: true, count: 0 })).toBe(COMMITS_FAILED)
    expect(commitsStatusOf({ loaded: false, failed: false, count: 0 })).toBe(null)
    expect(commitsStatusOf({ loaded: true, failed: false, count: 2 })).toBe(null)
  })

  it('labels the link to every commit on the branch', () => {
    expect(ALL_COMMITS_LABEL).toBe('All commits')
  })
})
