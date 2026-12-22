import { describe, expect, it } from 'bun:test'

import { GENESIS_HASH } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import type { ControlTx } from '../src/port'
import { controlTxOf, PostgresControlStore } from '../src/postgres'
import { InMemoryControlStore } from '../src/testing/memory'
import { SESSION, THREAD } from '../src/testing/conformance/support'

const methodNamesOf = (value: object): string[] => {
  const names = new Set<string>()
  for (let at: object | null = value; at !== null && at !== Object.prototype; ) {
    for (const name of Object.getOwnPropertyNames(at)) {
      const field: unknown = Reflect.get(value, name)
      if (name !== 'constructor' && typeof field === 'function') names.add(name)
    }
    at = Object.getPrototypeOf(at)
  }
  return [...names].sort()
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

describe('postgres control tx', () => {
  const testDb = useTestDatabase()

  const inTx = <T>(work: (tx: ControlTx) => Promise<T>): Promise<T> =>
    testDb().db.transaction((tx) => work(controlTxOf(tx)))

  const seeded = async () => {
    await new ControlPlane({ store: new PostgresControlStore(testDb().db) }).createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'project-1',
      mainThreadId: THREAD,
    })
  }

  it('offers the memory tx methods plus the byte-bounded event read', async () => {
    const memoryNames = await new InMemoryControlStore().transact(async (tx) => methodNamesOf(tx))
    const postgresNames = await inTx(async (tx) => methodNamesOf(tx))
    expect(postgresNames).toEqual(
      [...memoryNames.filter((name) => name !== 'clock'), 'readEventsByBytes'].sort(),
    )
    expect(postgresNames).toHaveLength(129)
  })

  it('reads the database clock', async () => {
    const before = Date.now()
    const at = await inTx((tx) => tx.now())
    expect(at).toMatch(ISO)
    expect(Date.parse(at)).toBeGreaterThanOrEqual(before - 60_000)
  })

  it('falls back to the database clock for an empty digest page', async () => {
    const page = await inTx((tx) => tx.listSessionDigests({ userId: 'nobody', limit: 5 }))
    expect(page.rows).toEqual([])
    expect(page.now).toMatch(ISO)
  })

  it('reads and locks a session row, and keeps the disk when no disk is asked', async () => {
    await seeded()
    const [read, locked] = await inTx(async (tx) => [
      await tx.readSession({ sessionId: SESSION }),
      await tx.lockSession(SESSION),
    ])
    expect(read?.sessionId).toBe(SESSION)
    expect(locked).toEqual(read)
    expect(await inTx((tx) => tx.lockSession('missing'))).toBeUndefined()

    const desire = (diskGb?: number | null) =>
      inTx(async (tx) => {
        const changed = await tx.setSessionPodDesired({
          sessionId: SESSION,
          vcpus: 2,
          memoryGb: 4,
          generation: 1,
          ...(diskGb === undefined ? {} : { diskGb }),
        })
        return { changed, row: await tx.readSession({ sessionId: SESSION }) }
      })
    expect((await desire(40)).row?.podDesiredDiskGb).toBe(40)
    const kept = await desire()
    expect(kept.changed).toBe(true)
    expect(kept.row?.podDesiredDiskGb).toBe(40)
    expect((await desire(null)).row?.podDesiredDiskGb).toBeNull()
  })

  it('creates threads at genesis, and ensures without a second row', async () => {
    await seeded()
    const thread = { threadId: 'thread-extra', sessionId: SESSION, visibility: 'visible' }
    const at = '2026-01-01T00:00:00.000Z'
    await inTx((tx) => tx.createThread({ ...thread, at }))
    await inTx((tx) => tx.ensureThread({ ...thread, at: '2026-02-01T00:00:00.000Z' }))
    await expect(inTx((tx) => tx.createThread({ ...thread, at }))).rejects.toThrow()

    const [read, locked, many, none] = await inTx(async (tx) => [
      await tx.readThread(thread.threadId),
      await tx.lockThread(thread.threadId),
      await tx.readThreads([thread.threadId, THREAD, 'missing']),
      await tx.readThreads([]),
    ])
    expect(read).toEqual({ ...thread, headSeq: 0, headHash: GENESIS_HASH })
    expect(locked).toEqual(read)
    expect(Array.isArray(many) && many.map((row) => row.threadId).sort()).toEqual(
      [thread.threadId, THREAD].sort(),
    )
    const stored = await testDb().db.orm.public.Thread.first({ id: thread.threadId })
    expect(stored?.createdAt.toISOString()).toBe(at)
    expect(none).toEqual([])
    expect(await inTx((tx) => tx.readThread('missing'))).toBeUndefined()
  })

  it('reads leases by session and by holder in session order', async () => {
    const plane = new ControlPlane({ store: new PostgresControlStore(testDb().db) })
    for (const sessionId of ['session-b', 'session-a', 'session-c']) {
      await plane.createSession({
        sessionId,
        userId: 'user-1',
        projectId: null,
        mainThreadId: `${sessionId}-main`,
      })
      await plane.grant({ sessionId, hostId: sessionId === 'session-c' ? 8 : 7 })
    }
    const [held, many, none, one, missing, locked, shared] = await inTx(async (tx) => [
      await tx.leasesHeldBy({ hostId: 7, limit: 5 }),
      await tx.readLeases(['session-a', 'session-c', 'missing']),
      await tx.readLeases([]),
      await tx.readLease('session-b'),
      await tx.readLease('missing'),
      await tx.lockLease('session-a'),
      await tx.shareLease('session-c'),
    ])
    expect(Array.isArray(held) && held.map((lease) => lease.sessionId)).toEqual([
      'session-a',
      'session-b',
    ])
    expect(Array.isArray(many) && many.map((lease) => lease.sessionId).sort()).toEqual([
      'session-a',
      'session-c',
    ])
    expect(none).toEqual([])
    expect(one).toMatchObject({ sessionId: 'session-b', holderHostId: 7 })
    expect(missing).toBeUndefined()
    expect(locked).toMatchObject({ sessionId: 'session-a' })
    expect(shared).toMatchObject({ sessionId: 'session-c', holderHostId: 8 })
    expect(await inTx((tx) => tx.leasesHeldBy({ hostId: 7, limit: 1 }))).toHaveLength(1)
  })

  it('claims, completes and replays an effect receipt', async () => {
    await seeded()
    const key = { threadId: THREAD, stepKey: 'step-1' }
    expect(await inTx((tx) => tx.readEffectReceipt(key))).toBeUndefined()
    expect(await inTx((tx) => tx.claimEffectReceipt(key))).toEqual({ kind: 'claimed' })
    expect(await inTx((tx) => tx.readEffectReceipt(key))).toBeUndefined()
    await inTx((tx) => tx.completeEffectReceipt({ ...key, result: { ok: [1, 'two'] } }))
    expect(await inTx((tx) => tx.readEffectReceipt(key))).toEqual({ ok: [1, 'two'] })
    expect(await inTx((tx) => tx.claimEffectReceipt(key))).toEqual({
      kind: 'replayed',
      result: { ok: [1, 'two'] },
    })

    const nullKey = { threadId: THREAD, stepKey: 'step-null' }
    await inTx((tx) => tx.claimEffectReceipt(nullKey))
    await inTx((tx) => tx.completeEffectReceipt({ ...nullKey, result: null }))
    expect(await inTx((tx) => tx.readEffectReceipt(nullKey))).toBeUndefined()
  })
})
