import { describe, expect, it } from 'bun:test'

import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import type { DigestViewRows } from '../src/port'
import { createSessionParams, T0 } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const SESSION = 'dvs-session'
const THREAD = 'dvs-thread'
const OTHER = 'dvs-other'
const OTHER_THREAD = 'dvs-other-thread'
const QUEUED_AT = '2026-11-02T12:00:00.456Z'

const AWKWARD_STATE = [
  '{"messages":[{"text":"he said \\"hi\\" & left"}]}',
  'single \' quote, double " quote, backslash \\, tab \t, newline \n, emoji 🎉, ünïcode',
  '{"nested":"$1 $$ :name ::text %"}',
  'x'.repeat(4_096),
].join('')

const seedSessions = async (): Promise<void> => {
  const plane = new ControlPlane({
    store: new PostgresControlStore(testDb().db),
    clock: () => T0,
  })
  await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
  await plane.createSession(createSessionParams({ sessionId: OTHER, mainThreadId: OTHER_THREAD }))
  await testDb().pool.query(
    `INSERT INTO "InboxEntry" ("sessionId", "inboxId", "kind", "payload", "postedAt")
     VALUES ($1, 1, 'message', $2, $3)`,
    [SESSION, JSON.stringify({ text: 'queued' }), QUEUED_AT],
  )
}

const seedView = async (args: {
  sessionId: string
  threadId: string
  atSeq: number
  foldKey: string | null
  state: string
}): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "SessionView" ("sessionId", "threadId", "atSeq", "foldKey", "state", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, now())`,
    [args.sessionId, args.threadId, args.atSeq, args.foldKey, args.state],
  )
}

const readViews = (sessionIds: readonly string[]): Promise<DigestViewRows> =>
  new PostgresControlStore(testDb().db).transact((tx) =>
    tx.readDigestViews({ sessionIds, threadIds: [THREAD] }),
  )

const selectsOf = (statements: readonly string[]): string[] =>
  statements.filter((statement) => statement.trimStart().toUpperCase().startsWith('SELECT'))

describe('digest view state read (postgres)', () => {
  it('returns the view state as text, unchanged, for one session', async () => {
    await seedSessions()
    await seedView({
      sessionId: SESSION,
      threadId: THREAD,
      atSeq: 7,
      foldKey: 'fold:7:abc',
      state: AWKWARD_STATE,
    })

    const read = await readViews([SESSION])

    expect(read.views).toHaveLength(1)
    expect(read.views[0]?.state).toBe(AWKWARD_STATE)
    expect(read.views[0]).toMatchObject({
      sessionId: SESSION,
      threadId: THREAD,
      atSeq: 7,
      foldKey: 'fold:7:abc',
    })
  }, 20_000)

  it('returns the other facts when the session has no view', async () => {
    await seedSessions()

    const read = await readViews([SESSION])

    expect(read.views).toEqual([])
    expect(read.threads.map((row) => row.threadId)).toEqual([THREAD])
    expect(read.queuedSince.get(SESSION)).toBe(QUEUED_AT)
  }, 20_000)

  it('returns every view state in a batch read', async () => {
    await seedSessions()
    await seedView({
      sessionId: SESSION,
      threadId: THREAD,
      atSeq: 2,
      foldKey: null,
      state: AWKWARD_STATE,
    })
    await seedView({
      sessionId: OTHER,
      threadId: OTHER_THREAD,
      atSeq: 3,
      foldKey: 'fold:3:def',
      state: '{"messages":[]}',
    })

    const read = await readViews([SESSION, OTHER])

    const states = new Map(read.views.map((row) => [row.sessionId, row]))
    expect(read.views).toHaveLength(2)
    expect(states.get(SESSION)?.state).toBe(AWKWARD_STATE)
    expect(states.get(OTHER)).toMatchObject({ state: '{"messages":[]}', foldKey: 'fold:3:def' })
  }, 20_000)

  it('reads one session with one statement and carries the state outside jsonb', async () => {
    await seedSessions()
    await seedView({
      sessionId: SESSION,
      threadId: THREAD,
      atSeq: 7,
      foldKey: 'fold:7:abc',
      state: AWKWARD_STATE,
    })

    const capture = countQueries()
    await readViews([SESSION])
    const statements = capture.stop()
    const selects = selectsOf(statements)

    expect(selects).toHaveLength(1)
    const statement = selects[0] ?? ''
    expect(statement.match(/"SessionView"/g)).toHaveLength(1)
    expect(statement).toContain('v."state"')
    expect(statement).toContain('CASE WHEN v."digestAt" = v."updatedAt"')
    expect(statement).not.toContain(`'state', CASE`)
  }, 20_000)

  it('keeps the batch read aggregating the views in one statement', async () => {
    await seedSessions()
    await seedView({
      sessionId: SESSION,
      threadId: THREAD,
      atSeq: 2,
      foldKey: null,
      state: '{"messages":[]}',
    })
    await seedView({
      sessionId: OTHER,
      threadId: OTHER_THREAD,
      atSeq: 3,
      foldKey: null,
      state: '{"messages":[]}',
    })

    const capture = countQueries()
    await readViews([SESSION, OTHER])
    const statements = capture.stop()
    const selects = selectsOf(statements)

    expect(selects).toHaveLength(1)
    expect(selects[0] ?? '').toContain(`'state', CASE WHEN v."digestAt" = v."updatedAt"`)
  }, 20_000)
})
