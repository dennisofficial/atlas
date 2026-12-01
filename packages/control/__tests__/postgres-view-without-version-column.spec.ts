import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import type { SessionViewRow } from '../src/port'
import { mint, said, SESSION, THREAD } from '../src/testing/conformance/support'

const SECOND_SESSION = 'session-2'
const SECOND_THREAD = 'thread-2'

const viewOf = (overrides: Partial<SessionViewRow> = {}): SessionViewRow => ({
  sessionId: SESSION,
  threadId: THREAD,
  atSeq: 4,
  foldKey: 'key-a',
  state: '{"a":1}',
  ...overrides,
})

describe('postgres session view without the version column', () => {
  const testDb = useTestDatabase()

  const store = () => new PostgresControlStore(testDb().db)

  const createSessions = async (control: ControlPlane) => {
    await control.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'project-1',
      mainThreadId: THREAD,
    })
    await control.createSession({
      sessionId: SECOND_SESSION,
      userId: 'user-1',
      projectId: 'project-1',
      mainThreadId: SECOND_THREAD,
    })
  }

  beforeEach(async () => {
    await testDb().pool.query('ALTER TABLE "public"."SessionView" DROP COLUMN "version"')
  })

  afterEach(async () => {
    await testDb().pool.query(
      'ALTER TABLE "public"."SessionView" ADD COLUMN IF NOT EXISTS "version" integer NOT NULL DEFAULT 0',
    )
  })

  it('writes, reads and lists views', async () => {
    const control = new ControlPlane({ store: store() })
    await createSessions(control)
    const postgres = store()
    await postgres.transact((tx) => tx.writeSessionView(viewOf()))
    await postgres.transact((tx) => tx.writeSessionView(viewOf({ atSeq: 5, foldKey: 'key-b' })))
    await postgres.transact((tx) =>
      tx.writeSessionView(
        viewOf({ sessionId: SECOND_SESSION, threadId: SECOND_THREAD, atSeq: 1, foldKey: null }),
      ),
    )
    const one = await postgres.transact((tx) => tx.readSessionView(SESSION))
    const many = await postgres.transact((tx) => tx.readSessionViews([SESSION, SECOND_SESSION]))
    expect(one).toEqual(viewOf({ atSeq: 5, foldKey: 'key-b' }))
    expect(many.map((row) => row.sessionId).sort()).toEqual([SESSION, SECOND_SESSION])
    expect(many.find((row) => row.sessionId === SECOND_SESSION)?.foldKey).toBeNull()
  })

  it('reads a cold view and a view committed by an append', async () => {
    const control = new ControlPlane({ store: store() })
    await createSessions(control)
    const lease = await control.grant({ sessionId: SESSION, hostId: 9001 })
    const outcome = await control.append({
      threadId: THREAD,
      epoch: lease.epoch,
      events: mint({
        bodies: [said('hi')],
        epoch: lease.epoch,
        from: await control.head({ threadId: THREAD }),
      }),
    })
    expect(outcome.ok).toBe(true)
    const read = await control.readSessionView({ sessionId: SESSION, threadId: THREAD })
    expect(read.at).toBe(1)
    const cold = await control.readSessionView({
      sessionId: SECOND_SESSION,
      threadId: SECOND_THREAD,
    })
    expect(cold.at).toBe(0)
  })
})
