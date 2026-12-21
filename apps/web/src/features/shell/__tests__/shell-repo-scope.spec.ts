import { describe, expect, it } from 'bun:test'

import type { SessionSummary } from '@dltech/atlas-protocol'

import { sidebarReposOf } from '../shell-repo-scope'
import { mergeSessions } from '../session-rows'
import { agoIso, projectOf, sessionOf, threadOf } from './fixtures'

const summary = (overrides: Partial<SessionSummary> = {}): SessionSummary => ({
  sessionId: 'ses-a',
  projectId: 'p1',
  title: 'Fix login',
  naming: false,
  mainThreadId: 'thr-a',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: agoIso(5),
  updatedAt: agoIso(2),
  archivedAt: null,
  ...overrides,
})

const withPullRequest = (repo: string, overrides: Partial<SessionSummary> = {}) =>
  summary({
    pullRequest: {
      repo,
      number: 7,
      url: `https://github.com/${repo}/pull/7`,
      state: 'open',
      checks: null,
      mergeable: null,
    },
    ...overrides,
  })

const mergedRows = (sessions: readonly SessionSummary[]) =>
  mergeSessions({
    entries: [{ project: projectOf('p1'), sessions: [] }],
    sessions,
  })

describe('sidebarReposOf', () => {
  it('collects the production row pull request repo', () => {
    expect(sidebarReposOf(mergedRows([withPullRequest('compai/app')]))).toContain('compai/app')
  })

  it('reaches a pull request on a nested teammate', () => {
    const rows = mergedRows([
      summary({ sessionId: 'root', createdAt: agoIso(9) }),
      withPullRequest('compai/nested', {
        sessionId: 'peer',
        createdAt: agoIso(8),
        spawnedBy: 'root',
      }),
    ])
    expect(sidebarReposOf(rows)).toContain('compai/nested')
  })

  it('keeps the legacy thread repo and pull requests for fixtures', () => {
    const rows = [
      {
        project: projectOf('p1'),
        sessions: [
          sessionOf(
            threadOf({
              id: 'legacy',
              repo: 'compai/thread-repo',
              pullRequests: [
                {
                  repo: 'compai/thread-pr',
                  number: 1,
                  url: 'https://github.com/compai/thread-pr/pull/1',
                  branch: 'main',
                },
              ],
            }),
          ),
        ],
      },
    ]
    expect(sidebarReposOf(rows)).toEqual(
      expect.arrayContaining(['compai/thread-repo', 'compai/thread-pr']),
    )
  })
})
