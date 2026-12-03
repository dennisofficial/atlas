import { afterAll, describe, expect, it } from 'bun:test'
import pg from 'pg'

import { ESessionStatus, ETurnCause } from '@dltech/atlas-core'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { PG_PRESENCE_LOCK_NAMESPACE } from '@dltech/atlas-protocol'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { branches, prStateOf } from '../src/testing/conformance/conformance-views.fixture'
import { createSessionParams, mint, said, T0, USER } from '../src/testing/conformance/support'

const testDb = useTestDatabase()
const clients: pg.Client[] = []

const HOST_BASE = 4711
const SESSION = 'dgs-session'
const THREAD = 'dgs-thread'
const TURNING = 'dgs-turning'
const TURNING_THREAD = 'dgs-turning-thread'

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
    [SESSION, JSON.stringify({ text: 'queued' }), T0],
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
})
