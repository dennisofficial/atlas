import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import pg from 'pg'

import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import {
  ESessionChangeDomain,
  PG_CHANGE_CHANNEL,
  sessionChangeSchema,
  type SessionChange,
} from '@dltech/atlas-protocol'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { announcePullRequestChangesIn } from '../src/postgres/postgres-views'
import { SESSION, THREAD } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const received: SessionChange[] = []
let listener: pg.Client | undefined

beforeAll(async () => {
  listener = new pg.Client(testDb().url)
  listener.on('notification', (message) => {
    if (message.payload === undefined || message.channel !== PG_CHANGE_CHANNEL) return
    received.push(sessionChangeSchema.parse(JSON.parse(message.payload)))
  })
  await listener.connect()
  await listener.query(`LISTEN ${PG_CHANGE_CHANNEL}`)
})

afterAll(async () => {
  await listener?.end()
})

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150))

const planeOf = (): ControlPlane =>
  new ControlPlane({
    store: new PostgresControlStore(testDb().db),
    clock: () => '2026-11-02T12:00:00.000Z',
  })

describe('session change domains (postgres)', () => {
  it('tags a pull request state announcement for each tracking session', async () => {
    await testDb().db.transaction((tx) =>
      announcePullRequestChangesIn({ tx, sessionIds: ['pr-session-a', 'pr-session-b'] }),
    )
    await settle()
    expect(received.filter((change) => change.sessionId.startsWith('pr-session-'))).toEqual([
      { sessionId: 'pr-session-a', domains: [ESessionChangeDomain.PullRequest] },
      { sessionId: 'pr-session-b', domains: [ESessionChangeDomain.PullRequest] },
    ])
  })

  it('reads the mark-read snapshot without the branch and pull request tables', async () => {
    const plane = planeOf()
    await plane.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'project-1',
      mainThreadId: THREAD,
    })
    await plane.readMarkReadSnapshot({ sessionId: SESSION })
    const counter = countQueries()
    const snapshot = await plane.readMarkReadSnapshot({ sessionId: SESSION })
    const statements = counter.stop()
    expect(snapshot).toEqual({ readSeq: null, lastTurnSeq: null, headSeq: 0, waiting: false })
    expect(statements.length).toBeGreaterThan(0)
    for (const statement of statements) {
      expect(statement).not.toMatch(/SessionBranch|SessionPullRequest|GithubPrState/)
    }

    const full = countQueries()
    await plane.listSessionDigests({
      userId: 'user-1',
      sessionId: SESSION,
      limit: 1,
      withView: true,
    })
    expect(statements.length).toBeLessThan(full.stop().length)
  })

  it('reads a pull request view from only the link and state tables', async () => {
    const plane = planeOf()
    const counter = countQueries()
    await plane.readDigestPullRequest({ sessionId: SESSION })
    const statements = counter.stop()
    const reads = statements.filter((statement) => !/^(BEGIN|COMMIT)/.test(statement.trim()))
    expect(reads.length).toBeGreaterThan(0)
    for (const statement of reads) {
      expect(statement).toMatch(/SessionBranch|SessionPullRequest|GithubPrState/)
    }
  })
})
