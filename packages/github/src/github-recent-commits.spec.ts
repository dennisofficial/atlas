import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test'
import { stubGlobal, unstubAllGlobals } from '@dltech/bun-test-shims'
import { EGithubCallSource } from './github-call-log'
import { GithubRepoReads } from './github-repo-reads'
import { commitChecksOf, ECommitChecks } from './github-recent-commits'
import { GithubUserReadFailed } from './github-user-reads'

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status })

const node = (overrides: Record<string, unknown> = {}) => ({
  oid: 'abc123',
  messageHeadline: 'fix(api): trim the log',
  committedDate: '2026-12-10T09:00:00Z',
  url: 'https://github.com/acme/atlas/commit/abc123',
  signature: { isValid: true },
  statusCheckRollup: { state: 'SUCCESS' },
  authors: {
    nodes: [
      {
        name: 'Dennis',
        user: {
          login: 'dennisofficial',
          avatarUrl: 'https://avatars.githubusercontent.com/u/34203433?s=64&v=4',
        },
      },
    ],
  },
  ...overrides,
})

const dataOf = (nodes: unknown[], repository: Record<string, unknown> = {}) => ({
  data: {
    repository: {
      url: 'https://github.com/acme/atlas',
      defaultBranchRef: { name: 'main' },
      object: { history: { nodes } },
      ...repository,
    },
  },
})

describe('GithubRepoReads.recentCommits', () => {
  let reads: GithubRepoReads
  let fetchStub: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchStub = vi.fn()
    stubGlobal('fetch', fetchStub)
    reads = new GithubRepoReads()
  })

  afterEach(() => {
    unstubAllGlobals()
  })

  const args = {
    source: EGithubCallSource.CommitHistory,
    token: 'gho_abc',
    owner: 'acme',
    repo: 'atlas',
    ref: 'main',
  }

  it('posts one budgeted graphql call asking for four commits with their authors and rollup', async () => {
    fetchStub.mockResolvedValue(json(dataOf([])))

    await reads.recentCommits(args)

    const [url, init] = fetchStub.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.github.com/graphql')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer gho_abc')
    const body = JSON.parse(String(init.body)) as { query: string; variables: unknown }
    expect(body.variables).toEqual({ owner: 'acme', repo: 'atlas', ref: 'main' })
    expect(body.query).toContain('history(first: 4)')
    expect(body.query).toContain('statusCheckRollup')
    expect(body.query).toContain('avatarUrl(size: 64)')
    expect(body.query).not.toContain('email')
  })

  it('maps a node to a commit, preferring the github account and reading the outer branch url', async () => {
    fetchStub.mockResolvedValue(
      json(
        dataOf([
          node(),
          node({
            oid: 'def456',
            messageHeadline: 'chore: release',
            signature: null,
            statusCheckRollup: { state: 'FAILURE' },
            authors: { nodes: [{ name: 'Tofik', user: null }] },
          }),
        ]),
      ),
    )

    const page = await reads.recentCommits(args)

    expect(page.url).toBe('https://github.com/acme/atlas/commits/main')
    expect(page.commits[0]).toEqual({
      sha: 'abc123',
      subject: 'fix(api): trim the log',
      authors: [
        {
          name: 'dennisofficial',
          avatarUrl: 'https://avatars.githubusercontent.com/u/34203433?s=64&v=4',
        },
      ],
      committedAt: '2026-12-10T09:00:00Z',
      verified: true,
      checks: ECommitChecks.Passing,
      url: 'https://github.com/acme/atlas/commit/abc123',
    })
    expect(page.commits[1]?.authors).toEqual([{ name: 'Tofik', avatarUrl: null }])
    expect(page.commits[1]?.verified).toBe(false)
    expect(page.commits[1]?.checks).toBe(ECommitChecks.Failing)
  })

  it('falls back to HEAD and the default branch name when no branch is bound', async () => {
    fetchStub.mockResolvedValue(json(dataOf([])))

    const page = await reads.recentCommits({ ...args, ref: null })

    const [, init] = fetchStub.mock.calls[0] as [string, RequestInit]
    expect((JSON.parse(String(init.body)) as { variables: unknown }).variables).toMatchObject({
      ref: 'HEAD',
    })
    expect(page.url).toBe('https://github.com/acme/atlas/commits/main')
  })

  it('answers an empty page for an empty or missing repository', async () => {
    fetchStub.mockResolvedValue(json({ data: { repository: null } }))

    expect(await reads.recentCommits(args)).toEqual({ commits: [], url: null })
  })

  it('answers no checks when the rollup is absent', async () => {
    fetchStub.mockResolvedValue(json(dataOf([node({ statusCheckRollup: null })])))

    const page = await reads.recentCommits(args)

    expect(page.commits[0]?.checks).toBeNull()
  })

  it('throws GithubUserReadFailed when github answers graphql errors', async () => {
    fetchStub.mockResolvedValue(
      json({ data: null, errors: [{ message: 'Could not resolve to a Repository' }] }),
    )

    const failure = await reads.recentCommits(args).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(GithubUserReadFailed)
    expect((failure as GithubUserReadFailed).status).toBe(502)
  })

  it('throws GithubUserReadFailed carrying the github status on a non-ok response', async () => {
    fetchStub.mockResolvedValue(new Response('bad credentials', { status: 401 }))

    const failure = await reads.recentCommits(args).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(GithubUserReadFailed)
    expect((failure as GithubUserReadFailed).status).toBe(401)
  })
})

describe('commitChecksOf', () => {
  it('maps github rollup states to lowercase outcomes', () => {
    expect(commitChecksOf('SUCCESS')).toBe(ECommitChecks.Passing)
    expect(commitChecksOf('FAILURE')).toBe(ECommitChecks.Failing)
    expect(commitChecksOf('ERROR')).toBe(ECommitChecks.Failing)
    expect(commitChecksOf('PENDING')).toBe(ECommitChecks.Pending)
    expect(commitChecksOf('EXPECTED')).toBe(ECommitChecks.Pending)
    expect(commitChecksOf(null)).toBeNull()
    expect(commitChecksOf(undefined)).toBeNull()
    expect(commitChecksOf('SOMETHING')).toBeNull()
  })
})
