import { afterAll, describe, expect, it } from 'bun:test'
import pg from 'pg'

import { ESessionStatus, ETurnCause } from '@dltech/atlas-core'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { PG_PRESENCE_LOCK_NAMESPACE } from '@dltech/atlas-protocol'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import type { DigestViewRows } from '../src/port'
import { branches, prStateOf } from '../src/testing/conformance/conformance-views.fixture'
import { createSessionParams, mint, said, T0, USER } from '../src/testing/conformance/support'

const testDb = useTestDatabase()
const clients: pg.Client[] = []

const HOST_BASE = 4711
const SESSION = 'dgs-session'
const THREAD = 'dgs-thread'
const TURNING = 'dgs-turning'
const TURNING_THREAD = 'dgs-turning-thread'
const QUEUED_AT = '2026-11-02T12:00:00.456Z'
const HOUR_MS = 60 * 60 * 1000

afterAll(async () => {
  for (const client of clients.splice(0)) await client.end().catch(() => undefined)
})

const holdPresence = async (hostId: number): Promise<pg.Client> => {
  const client = new pg.Client(testDb().url)
  clients.push(client)
  await client.connect()
  await client.query('SELECT pg_advisory_lock($1, $2)', [PG_PRESENCE_LOCK_NAMESPACE, hostId])
  return client
}

const seedPrState = async (): Promise<void> => {
  const row = prStateOf({ number: 3, state: 'open', updatedAt: T0 })
  await testDb().pool.query(
    `INSERT INTO "GithubPrState" ("repoFullName", "prNumber", "title", "url", "state",
      "headBranch", "headRepoFullName", "headSha", "checksRunning", "checksPassed",
      "checksFailed", "mergeable", "updatedAt", "closedAt", "mergedAt")
     VALUES ($1, $2, $3, 'https://x', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [
      row.repo,
      row.number,
      row.title,
      row.state,
      'feat',
      row.headRepoFullName ?? null,
      row.headSha,
      row.checksRunning,
      row.checksPassed,
      row.checksFailed,
      row.mergeable,
      row.updatedAt,
      null,
      null,
    ],
  )
  await testDb().pool.query(
    `INSERT INTO "InboxEntry" ("sessionId", "inboxId", "kind", "payload", "postedAt")
     VALUES ($1, 1, 'message', $2, $3)`,
    [SESSION, JSON.stringify({ text: 'queued' }), QUEUED_AT],
  )
}

const seeded = async (): Promise<{
  plane: ControlPlane
  presence: pg.Client
  hostId: number
}> => {
  const hostId = HOST_BASE + clients.length
  const presence = await holdPresence(hostId)
  const plane = new ControlPlane({
    store: new PostgresControlStore(testDb().db),
    clock: () => T0,
  })
  await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
  const lease = await plane.grant({ sessionId: SESSION, hostId })
  const appended = await plane.append({
    threadId: THREAD,
    epoch: lease.epoch,
    events: mint({
      bodies: [said('hello'), branches],
      epoch: lease.epoch,
      threadId: THREAD,
    }),
  })
  if (!appended.ok) throw new Error(JSON.stringify(appended.refusal))
  await plane.createSession(
    createSessionParams({ sessionId: TURNING, mainThreadId: TURNING_THREAD }),
  )
  const turning = await plane.grant({ sessionId: TURNING, hostId })
  const started = await plane.append({
    threadId: TURNING_THREAD,
    epoch: turning.epoch,
    events: mint({
      bodies: [{ type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input }],
      epoch: turning.epoch,
      threadId: TURNING_THREAD,
    }),
  })
  if (!started.ok) throw new Error(JSON.stringify(started.refusal))
  await seedPrState()
  return { plane, presence, hostId }
}

const digestReads = (statements: readonly string[]): string[] =>
  statements.filter((statement) => statement.trimStart().toUpperCase().startsWith('SELECT'))

const insertPrState = async (args: {
  number: number
  headRepo: string
  headBranch: string
  closedAt: string | null
  updatedAt?: string
}): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "GithubPrState" ("repoFullName", "prNumber", "title", "url", "state",
      "headBranch", "headRepoFullName", "headSha", "updatedAt", "closedAt")
     VALUES ($1, $2, $3, 'https://x', 'closed', $4, $5, 'b2', $6, $7)`,
    [
      args.headRepo,
      args.number,
      `PR ${args.number}`,
      args.headBranch,
      args.headRepo,
      args.updatedAt ?? args.closedAt ?? T0,
      args.closedAt,
    ],
  )
}

const branchOfFirstSession = async (): Promise<{
  headRepo: string
  branch: string
  firstSeenAt: Date
}> => {
  const { rows } = await testDb().pool.query(
    `SELECT "headRepo", "branch", "firstSeenAt" FROM "SessionBranch" WHERE "sessionId" = $1`,
    [SESSION],
  )
  const row = rows[0] as { headRepo: string; branch: string; firstSeenAt: Date } | undefined
  if (row === undefined) throw new Error('no branch row seeded')
  return row
}

const readViews = (sessionIds: readonly string[]): Promise<DigestViewRows> =>
  new PostgresControlStore(testDb().db).transact((tx) =>
    tx.readDigestViews({ sessionIds, threadIds: [] }),
  )

type CapturedQuery = { text: string; values: readonly unknown[] }

const explainedPlanOf = async (query: CapturedQuery): Promise<string> => {
  const { rows } = await testDb().pool.query(`EXPLAIN ${query.text}`, [...query.values])
  return rows.map((row) => String((row as { 'QUERY PLAN': string })['QUERY PLAN'])).join('\n')
}

const captureQueries = (): { queries: CapturedQuery[]; stop: () => CapturedQuery[] } => {
  const prototype = pg.Client.prototype as unknown as { query: (...args: unknown[]) => unknown }
  const original = prototype.query
  const queries: CapturedQuery[] = []
  prototype.query = function (this: unknown, ...args: unknown[]) {
    const first = args[0]
    const text = typeof first === 'string' ? first : (first as { text?: unknown } | undefined)?.text
    const bound =
      typeof first === 'string' ? args[1] : (first as { values?: unknown } | undefined)?.values
    if (typeof text === 'string')
      queries.push({ text, values: (bound as unknown[] | undefined) ?? [] })
    return Reflect.apply(original, this, args)
  }
  return {
    queries,
    stop: () => {
      prototype.query = original
      return queries
    },
  }
}

const seedDigestPressure = async (): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "Session" ("id", "userId", "mainThreadId", "nextInboxId", "createdAt",
       "modelRef", "modelEffort", "modelFast", "credentialSource", "sandboxType", "nested",
       "lastSurface", "podSizeGeneration")
     SELECT 'bulk-' || n, 'user_bulk', 'bulk-thr-' || n, 1, now(),
       'anthropic/claude-haiku-4-5', 'medium', false, 'platform', 'vm', true, 'web', 0
       FROM generate_series(1, 5000) AS n`,
  )
  await testDb().pool.query(
    `INSERT INTO "SessionBranch" ("sessionId", "headRepo", "branch", "firstSeenSeq", "firstSeenAt")
     SELECT 'bulk-' || n, 'bulk/repo', 'bulk-' || n, 0, now() FROM generate_series(1, 5000) AS n`,
  )
  await testDb().pool.query(
    `INSERT INTO "SessionPullRequest" ("sessionId", "repoFullName", "prNumber")
     SELECT 'bulk-' || n, 'bulk/repo', n FROM generate_series(1, 5000) AS n`,
  )
  await testDb().pool.query(
    `INSERT INTO "Lease" ("sessionId", "epoch", "holderHostId", "wantsHolder")
     SELECT 'bulk-' || n, 0, NULL, false FROM generate_series(1, 5000) AS n`,
  )
  for (const table of ['Session', 'SessionBranch', 'SessionPullRequest', 'Lease'])
    await testDb().pool.query(`ANALYZE "${table}"`)
}

const indexScanOn = (index: string): RegExp =>
  new RegExp(`Index (Only )?Scan (using|on) "${index}"`)

const digestViewStatementOf = async (plane: ControlPlane): Promise<CapturedQuery> => {
  const capture = captureQueries()
  await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
  const captured = capture.stop()
  const statement = captured.find(
    (query) =>
      query.text.includes('"GithubPrState"') && query.text.trimStart().startsWith('SELECT'),
  )
  if (statement === undefined) throw new Error('digest view statement not found')
  return statement
}

describe('digest recompute statements (postgres)', () => {
  it('reads thread, view, lease, presence, inbox and pull requests in one statement', async () => {
    const { plane } = await seeded()

    const counter = countQueries()
    const page = await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
    const reads = digestReads(counter.stop())
    const digest = page.find((row) => row.sessionId === SESSION)

    expect(reads).toHaveLength(2)
    const viewRead = reads[1] ?? ''
    expect(viewRead).toContain('"Thread"')
    expect(viewRead).toContain('"SessionView"')
    expect(viewRead).toContain('"Lease"')
    expect(viewRead).toContain('pg_locks')
    expect(viewRead).toContain('"InboxEntry"')
    expect(viewRead).toContain('"SessionBranch"')
    expect(viewRead).toContain('"GithubPrState"')

    expect(digest?.view).not.toBeNull()
    expect(digest?.view?.primaryBranch).toBe('feat')
    expect(digest?.view?.pullRequest).toMatchObject({ number: 3, state: 'open' })
  }, 20_000)

  it('reads the holder as live only while its presence lock is held', async () => {
    const { plane, presence, hostId } = await seeded()
    const statusOf = async (): Promise<string | undefined> => {
      const digests = await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
      return digests.find((row) => row.sessionId === TURNING)?.view?.status.state
    }

    expect(await statusOf()).toBe(ESessionStatus.Thinking)
    await presence.query('SELECT pg_advisory_unlock($1, $2)', [PG_PRESENCE_LOCK_NAMESPACE, hostId])
    expect(await statusOf()).toBe(ESessionStatus.Resuming)
  }, 20_000)

  it('reads the queued-since instant exactly as the per-table reader does', async () => {
    await seeded()
    const store = new PostgresControlStore(testDb().db)
    const read = await readViews([SESSION])
    const [first] = await store.transact((tx) =>
      tx.firstUnconsumedMessages({ sessionIds: [SESSION] }),
    )

    expect(read.queuedSince.get(SESSION)).toBe(QUEUED_AT)
    expect(read.queuedSince.get(SESSION)).toBe(first?.postedAt)
    expect(Date.parse(read.queuedSince.get(SESSION) ?? '')).toBe(Date.parse(QUEUED_AT))
  }, 20_000)

  it('lists a closed pull request only when it ended after the branch was first seen', async () => {
    await seeded()
    const branch = await branchOfFirstSession()
    const seenAt = branch.firstSeenAt.getTime()
    const head = { headRepo: branch.headRepo, headBranch: branch.branch }
    await insertPrState({
      ...head,
      number: 4,
      closedAt: new Date(seenAt - HOUR_MS).toISOString(),
    })
    await insertPrState({
      ...head,
      number: 5,
      closedAt: new Date(seenAt + HOUR_MS).toISOString(),
    })

    const read = await readViews([SESSION])

    expect(read.pullRequests.map((pullRequest) => pullRequest.number).sort()).toEqual([3, 5])
  }, 20_000)

  it('reaches the pull request states from the tracked rows, not a scan of GithubPrState', async () => {
    const { plane } = await seeded()
    await testDb().pool.query(
      `INSERT INTO "GithubPrState" ("repoFullName", "prNumber", "title", "url", "state",
        "headBranch", "headRepoFullName", "headSha", "updatedAt")
       SELECT 'unrelated/repo', pr, 'PR ' || pr, 'https://x', 'open', 'feat-' || pr,
         'unrelated/repo', 'sha', now()
       FROM unnest($1::int[]) AS pr`,
      [Array.from({ length: 400 }, (_, index) => index + 1000)],
    )
    await testDb().pool.query('ANALYZE "GithubPrState"')
    await testDb().pool.query(
      `INSERT INTO "SessionPullRequest" ("sessionId", "repoFullName", "prNumber")
       VALUES ($1, 'acme/app', 3) ON CONFLICT DO NOTHING`,
      [SESSION],
    )

    const plan = await explainedPlanOf(await digestViewStatementOf(plane))

    expect(plan).toContain('"GithubPrState"')
    expect(plan).not.toContain('Seq Scan on "GithubPrState"')
    expect(plan).toContain('Index Scan using "GithubPrState_headRepoFullName_headBranch_idx')
    expect(plan).toContain('Index Scan using "GithubPrState_pkey"')
  }, 30_000)

  it('reaches the branch, subscription and lease tables by index, not a sequential scan', async () => {
    const { plane } = await seeded()
    await seedDigestPressure()
    const plan = await explainedPlanOf(await digestViewStatementOf(plane))

    expect(plan).not.toMatch(/Seq Scan on "(SessionBranch|SessionPullRequest|Lease)"/)
    expect(plan).toMatch(indexScanOn('V2SessionBranch_pkey'))
    expect(plan).toMatch(indexScanOn('V2SessionPullRequest_pkey'))
    expect(plan).toMatch(indexScanOn('V2Lease_pkey'))
  }, 30_000)
})
