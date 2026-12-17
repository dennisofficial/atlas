import { describe, expect, it } from 'bun:test'

import { githubRepoListSchema, projectRecentCommitsSchema } from '../web'

describe('github repos wire', () => {
  it('parses a repo summary and rejects a bad full name', () => {
    const repo = {
      fullName: 'octocat/Hello-World',
      isPrivate: false,
      defaultBranch: 'main',
      pushedAt: null,
    }
    expect(githubRepoListSchema.safeParse([repo]).success).toBe(true)
    expect(githubRepoListSchema.safeParse([{ ...repo, fullName: 'nope' }]).success).toBe(false)
  })

  it('parses recent commits and rejects an unknown checks state', () => {
    const commit = {
      sha: 'abc123',
      subject: 'fix(api): trim the log',
      authors: [
        {
          name: 'dennisofficial',
          avatarUrl: 'https://avatars.githubusercontent.com/u/34203433?s=64&v=4',
        },
        { name: 'Tofik', avatarUrl: null },
      ],
      committedAt: '2026-12-10T09:00:00Z',
      verified: true,
      checks: 'passing',
      url: 'https://github.com/acme/atlas/commit/abc123',
    }
    expect(projectRecentCommitsSchema.safeParse({ commits: [commit], url: null }).success).toBe(
      true,
    )
    expect(
      projectRecentCommitsSchema.safeParse({ commits: [commit], url: null }).data,
    ).toBeDefined()
    expect(
      projectRecentCommitsSchema.safeParse({
        commits: [{ ...commit, checks: 'green' }],
        url: null,
      }).success,
    ).toBe(false)
    expect(
      projectRecentCommitsSchema.safeParse({
        commits: [{ ...commit, checks: null }],
        url: 'https://github.com/acme/atlas/commits/main',
      }).success,
    ).toBe(true)
    expect(
      projectRecentCommitsSchema.safeParse({
        commits: [{ ...commit, authors: ['dennisofficial'] }],
        url: null,
      }).success,
    ).toBe(false)
  })
})
