import { describe, expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import type { DigestViewRows, TrackedPullRequestRow } from '../src/port'
import { PostgresControlStore } from '../src/postgres'
import { createSessionParams, T0 } from '../src/testing/conformance/support'
import {
  captureQueries,
  explainedPlanOf,
  statementReadingPrStates,
  type CapturedQuery,
} from './capture-queries.fixture'

const testDb = useTestDatabase()

const FIRST = 'dps-first'
const SECOND = 'dps-second'
const BARE = 'dps-bare'
const UPDATED_AT = '2026-11-02T12:00:00.456Z'

const FIRST_SEEN_AT = '2026-11-01T00:00:00.000Z'

const stored = (args: {
  number: number
  headBranch: string
  headRepoFullName: string | null
  mergedAt?: string
}) => ({
  repo: 'acme/app',
  number: args.number,
  title: `PR "${args.number}" \\ é 🎉`,
  state: args.mergedAt === undefined ? 'open' : 'merged',
  headSha: `sha-${args.number}`,
  checksRunning: 1,
  checksPassed: 2,
  checksFailed: 3,
  checksExpected: 4,
  mergeQueued: true,
  autoMerge: false,
  mergeable: args.mergedAt === undefined ? null : true,
  updatedAt: UPDATED_AT,
  closedAt: args.mergedAt ?? null,
  mergedAt: args.mergedAt ?? null,
  headRepoFullName: args.headRepoFullName,
  headBranch: args.headBranch,
})

const BOTH = stored({ number: 1, headBranch: 'feat-both', headRepoFullName: 'acme/app' })
const BY_BRANCH = stored({
  number: 2,
  headBranch: 'feat-shared',
  headRepoFullName: 'acme/app',
  mergedAt: UPDATED_AT,
})
const BY_SUBSCRIPTION = stored({ number: 3, headBranch: 'feat-gone', headRepoFullName: null })
const STATES = [BOTH, BY_BRANCH, BY_SUBSCRIPTION]

const insertState = async (state: ReturnType<typeof stored>): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "GithubPrState" ("repoFullName", "prNumber", "title", "url", "state",
      "headSha", "checksRunning", "checksPassed", "checksFailed", "checksExpected",
      "mergeQueued", "autoMerge", "mergeable", "updatedAt", "closedAt", "mergedAt",
      "headRepoFullName", "headBranch")
     VALUES ($1, $2, $3, 'https://x', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
       $16, $17)`,
    Object.values(state),
  )
}

const insertBranch = async (sessionId: string, branch: string): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "SessionBranch" ("sessionId", "headRepo", "branch", "firstSeenSeq", "firstSeenAt")
     VALUES ($1, 'acme/app', $2, 1, $3)`,
    [sessionId, branch, FIRST_SEEN_AT],
  )
}

const insertSubscription = async (args: {
  sessionId: string
  repo: string
  number: number
}): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "SessionPullRequest" ("sessionId", "repoFullName", "prNumber")
     VALUES ($1, $2, $3)`,
    [args.sessionId, args.repo, args.number],
  )
}

const seed = async (): Promise<void> => {
  const plane = new ControlPlane({ store: new PostgresControlStore(testDb().db), clock: () => T0 })
  for (const sessionId of [FIRST, SECOND, BARE])
    await plane.createSession(
      createSessionParams({ sessionId, mainThreadId: `${sessionId}-thread` }),
    )
  for (const state of STATES) await insertState(state)
  await insertBranch(FIRST, 'feat-both')
  await insertBranch(FIRST, 'feat-shared')
  await insertBranch(SECOND, 'feat-shared')
  await insertBranch(SECOND, 'feat-without-pull-request')
  await insertSubscription({ sessionId: FIRST, repo: 'acme/app', number: 1 })
  await insertSubscription({ sessionId: FIRST, repo: 'github.com/Acme/App', number: 1 })
  await insertSubscription({ sessionId: FIRST, repo: 'GitHub.com/Acme/App', number: 3 })
  await insertSubscription({ sessionId: FIRST, repo: 'acme/app', number: 404 })
  await insertSubscription({ sessionId: SECOND, repo: 'Acme/App', number: 1 })
}

const bothReadersOf = async (
  sessionIds: readonly string[],
): Promise<{
  digest: DigestViewRows
  perTable: TrackedPullRequestRow[]
  statement: CapturedQuery
}> => {
  const store = new PostgresControlStore(testDb().db)
  const capture = captureQueries()
  const digest = await store.transact((tx) => tx.readDigestViews({ sessionIds, threadIds: [] }))
  const statement = statementReadingPrStates(capture.stop())
  const perTable = await store.transact((tx) => tx.readTrackedPullRequests(sessionIds))
  return { digest, perTable, statement }
}

const prStatesColumnOf = async (statement: CapturedQuery): Promise<unknown> => {
  const { rows } = await testDb().pool.query(statement.text, [...statement.values])
  const states = JSON.parse((rows[0] as { prStates: string }).prStates) as { number: number }[]
  return states.sort((left, right) => left.number - right.number)
}

const bySession = (rows: readonly TrackedPullRequestRow[]): TrackedPullRequestRow[] =>
  [...rows].sort((left, right) => left.sessionId.localeCompare(right.sessionId))

const numbersOf = (rows: readonly TrackedPullRequestRow[], sessionId: string): number[] =>
  rows
    .filter((row) => row.sessionId === sessionId)
    .map((row) => row.number)
    .sort()

const seedUnrelatedStates = async (): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "GithubPrState" ("repoFullName", "prNumber", "title", "url", "state",
      "headBranch", "headRepoFullName", "headSha", "updatedAt")
     SELECT 'unrelated/repo', n, 'PR', 'https://x', 'open', 'feat-' || n, 'unrelated/repo', 'sha',
       now() FROM generate_series(1000, 3000) AS n`,
  )
  await testDb().pool.query('ANALYZE "GithubPrState"')
}

describe('digest pull request states (postgres)', () => {
  it('returns each tracked pull request once with every field, however it is reached', async () => {
    await seed()

    const { digest, perTable, statement } = await bothReadersOf([FIRST])

    expect(await prStatesColumnOf(statement)).toEqual(STATES)
    expect(numbersOf(digest.pullRequests, FIRST)).toEqual([1, 2, 3])
    expect(digest.pullRequests).toEqual(perTable)
  }, 20_000)

  it('shares one state between the sessions of a batch', async () => {
    await seed()

    const { digest, perTable, statement } = await bothReadersOf([FIRST, SECOND, BARE])

    expect(await prStatesColumnOf(statement)).toEqual(STATES)
    expect(numbersOf(digest.pullRequests, FIRST)).toEqual([1, 2, 3])
    expect(numbersOf(digest.pullRequests, SECOND)).toEqual([1, 2])
    expect(numbersOf(digest.pullRequests, BARE)).toEqual([])
    expect(bySession(digest.pullRequests)).toEqual(bySession(perTable))
  }, 20_000)

  it('returns an empty list for a session that tracks nothing', async () => {
    await seed()

    const { digest, statement } = await bothReadersOf([BARE])

    expect(await prStatesColumnOf(statement)).toEqual([])
    expect(digest.pullRequests).toEqual([])
  }, 20_000)

  it('reads the states by index for one session and for a batch', async () => {
    await seed()
    await seedUnrelatedStates()

    for (const sessionIds of [[FIRST], [FIRST, SECOND, BARE]]) {
      const { statement } = await bothReadersOf(sessionIds)
      const plan = await explainedPlanOf({ pool: testDb().pool, query: statement })

      expect(plan).toContain('"GithubPrState"')
      expect(plan).not.toContain('Seq Scan on "GithubPrState"')
    }
  }, 30_000)
})
