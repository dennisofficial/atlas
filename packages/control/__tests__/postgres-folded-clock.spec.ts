import { describe, expect, it } from 'bun:test'

import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { mint, said, SESSION, THREAD, USER } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const clockReads = (statements: readonly string[]): string[] =>
  statements.filter((statement) => statement.includes('clock_timestamp()'))

const standaloneClockReads = (statements: readonly string[]): string[] =>
  statements.filter((statement) => statement.trim().startsWith('SELECT clock_timestamp()'))

const planeOver = (): ControlPlane =>
  new ControlPlane({ store: new PostgresControlStore(testDb().db) })

const seeded = async (): Promise<ControlPlane> => {
  const plane = planeOver()
  await plane.createSession({
    sessionId: SESSION,
    userId: USER,
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const lease = await plane.grant({ sessionId: SESSION, hostId: 9001 })
  const outcome = await plane.append({
    threadId: THREAD,
    epoch: lease.epoch,
    events: mint({
      bodies: [said('hi')],
      epoch: lease.epoch,
      from: await plane.head({ threadId: THREAD }),
    }),
  })
  if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
  await plane.readSessionView({ sessionId: SESSION, threadId: THREAD })
  return plane
}

describe('postgres clock folded into the read that needs it', () => {
  it('reads the digest clock inside the digest statement', async () => {
    const plane = await seeded()
    const counter = countQueries()
    const [digest] = await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
    const statements = counter.stop()
    const clock = clockReads(statements)

    expect(digest?.view).not.toBeNull()
    expect(standaloneClockReads(statements)).toEqual([])
    expect(clock).toHaveLength(1)
    expect(clock[0]).toContain('"public"."Session"')
    expect(clock[0]).toContain('clock_timestamp() AS "now"')
  })

  it('reads the view clock inside the thread statement', async () => {
    const plane = await seeded()
    const counter = countQueries()
    const read = await plane.readSessionView({ sessionId: SESSION, threadId: THREAD })
    const statements = counter.stop()
    const clock = clockReads(statements)

    expect(read.at).toBe(1)
    expect(standaloneClockReads(statements)).toEqual([])
    expect(clock).toHaveLength(1)
    expect(clock[0]).toContain('"public"."Thread"')
    expect(clock[0]).toContain('clock_timestamp() AS "now"')
  })

  it('reads the busy clock inside the thread statement', async () => {
    const plane = await seeded()
    const counter = countQueries()
    const busy = await plane.readSessionBusy({ sessionId: SESSION, threadId: THREAD })
    const statements = counter.stop()
    const clock = clockReads(statements)

    expect(busy.at).toBe(1)
    expect(standaloneClockReads(statements)).toEqual([])
    expect(clock).toHaveLength(1)
    expect(clock[0]).toContain('"public"."Thread"')
  })

  it('reads the roster clock inside the digest statement', async () => {
    const plane = await seeded()
    const counter = countQueries()
    const roster = await plane.sessionsOf({ sessionId: SESSION })
    const statements = counter.stop()
    const clock = clockReads(statements)

    expect(roster.sessions).toHaveLength(1)
    expect(standaloneClockReads(statements)).toEqual([])
    expect(clock).toHaveLength(1)
    expect(clock[0]).toContain('"public"."Session"')
  })
})
