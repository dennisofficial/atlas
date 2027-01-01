import { describe, expect, it } from 'bun:test'
import { chainHash, digestOf, PENDING_INPUTS_FOLD, toThreadId } from '@dltech/atlas-core'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { mint, said, SESSION, THREAD } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const sealed = async () => {
  const plane = new ControlPlane({
    store: new PostgresControlStore(testDb().db),
    clock: () => '2026-11-02T12:00:00.000Z',
  })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const lease = await plane.grant({ sessionId: SESSION, hostId: 9001 })
  const events = mint({
    bodies: Array.from({ length: 12 }, (_, index) => said(`m${index}`)),
    epoch: lease.epoch,
  })
  await plane.append({ threadId: THREAD, epoch: lease.epoch, events })
  return { plane, epoch: lease.epoch, events }
}

const rowOf = (args: {
  events: ReturnType<typeof mint>
  epoch: number
  atSeq: number
  threadId?: string
  foldVersion?: string
}) => {
  const state = JSON.stringify({ at: args.atSeq })
  const event = args.events[args.atSeq - 1]
  if (event === undefined) throw new Error('no such event')
  return {
    threadId: args.threadId ?? THREAD,
    atSeq: args.atSeq,
    headHash: chainHash(event),
    foldVersion: args.foldVersion ?? '1',
    digest: digestOf(state),
    state,
    stateBytes: state.length,
    eventsFolded: args.atSeq,
    pendingInputs: 0,
    owesEnding: false,
    epoch: args.epoch,
  }
}

const childWithEvents = async (args: { plane: ControlPlane; epoch: number }) => {
  const threadId = toThreadId('thread-child')
  await args.plane.createThread({ threadId, sessionId: SESSION })
  const head = await args.plane.head({ threadId })
  const events = mint({ bodies: [said('c0')], epoch: args.epoch, from: head, threadId })
  const outcome = await args.plane.append({ threadId, epoch: args.epoch, events })
  if (!outcome.ok) throw new Error('append refused')
  return { threadId, events }
}

const rowsOf = async (args: {
  plane: ControlPlane
  threadId: string
  foldVersion: string
}): Promise<number[]> => (await args.plane.readCheckpoints(args)).rows.map((row) => row.atSeq)

const storeState = (args: { state: string }) =>
  testDb().pool.query(`UPDATE "public"."ThreadCheckpoint" SET "state" = $2 WHERE "threadId" = $1`, [
    THREAD,
    args.state,
  ])

describe('thread checkpoints (postgres)', () => {
  it('cascades the rows with their thread, as the event rows do', async () => {
    const { rows } = await testDb().pool.query(
      `SELECT confdeltype FROM pg_constraint WHERE conname = 'ThreadCheckpoint_threadId_fkey'`,
    )
    expect(rows.map((row) => row.confdeltype)).toEqual(['c'])
  })

  it('reads the head, the headers and the newest state in one statement', async () => {
    const { plane, epoch, events } = await sealed()
    for (const atSeq of [6, 8, 10]) await plane.writeCheckpoint(rowOf({ events, epoch, atSeq }))
    const counter = countQueries()
    const read = await plane.readCheckpoints({ threadId: THREAD, foldVersion: '1' })
    const statements = counter.stop()
    expect(read.rows.map((row) => row.atSeq)).toEqual([10, 8, 6])
    expect(read.newest?.state).toBe(JSON.stringify({ at: 10 }))
    expect(statements).toHaveLength(1)
  })

  it('skips a newer row whose event hash changed and reads the state of the next one', async () => {
    const { plane, epoch, events } = await sealed()
    for (const atSeq of [6, 8]) await plane.writeCheckpoint(rowOf({ events, epoch, atSeq }))
    await testDb().pool.query(
      `UPDATE "public"."ThreadCheckpoint" SET "headHash" = $2 WHERE "threadId" = $1 AND "atSeq" = 8`,
      [THREAD, 'f'.repeat(64)],
    )
    const read = await plane.readCheckpoints({ threadId: THREAD, foldVersion: '1' })
    expect(read.rows.map((row) => row.atSeq)).toEqual([6])
    expect(read.newest).toMatchObject({ atSeq: 6, state: JSON.stringify({ at: 6 }) })
  })

  it('stores a repetitive state in a fraction of its size', async () => {
    const { plane, epoch, events } = await sealed()
    const state = JSON.stringify({ tools: Array.from({ length: 5000 }, () => 'same schema') })
    await plane.writeCheckpoint({
      ...rowOf({ events, epoch, atSeq: 10 }),
      state,
      digest: digestOf(state),
      stateBytes: state.length,
    })
    const { rows } = await testDb().pool.query(
      `SELECT octet_length("state") AS stored, "stateBytes" FROM "public"."ThreadCheckpoint"`,
    )
    expect(rows[0].stateBytes).toBe(state.length)
    expect(rows[0].stored).toBeLessThan(state.length / 10)
    const read = await plane.readCheckpoints({ threadId: THREAD, foldVersion: '1' })
    expect(read.newest?.state).toBe(state)
  })

  it('reads a state an older release stored as plain JSON', async () => {
    const { plane, epoch, events } = await sealed()
    await plane.writeCheckpoint(rowOf({ events, epoch, atSeq: 10 }))
    const state = JSON.stringify({ at: 10 })
    await storeState({ state })
    const key = { threadId: THREAD, foldVersion: '1', atSeq: 10 }
    expect((await plane.readCheckpoints(key)).newest?.state).toBe(state)
    expect((await plane.readCheckpoint(key))?.state).toBe(state)
  })

  it('reads no state from a damaged row and still answers its header', async () => {
    const { plane, epoch, events } = await sealed()
    await plane.writeCheckpoint(rowOf({ events, epoch, atSeq: 10 }))
    await storeState({ state: 'zstd:bm90IGEgZnJhbWU=' })
    const key = { threadId: THREAD, foldVersion: '1', atSeq: 10 }
    const read = await plane.readCheckpoints(key)
    expect(read.rows.map((row) => row.atSeq)).toEqual([10])
    expect(read.newest).toBeUndefined()
    expect(await plane.readCheckpoint(key)).toBeUndefined()
  })

  it('sweeps the aged rows of a fold version no thread writes any more', async () => {
    const { plane, epoch, events } = await sealed()
    const child = await childWithEvents({ plane, epoch })
    await plane.writeCheckpoint(rowOf({ events, epoch, atSeq: 6, foldVersion: 'a'.repeat(64) }))
    await testDb().pool.query(
      `UPDATE "public"."ThreadCheckpoint" SET "createdAt" = now() - interval '2 hours'
        WHERE "threadId" = $1 AND "foldVersion" = $2`,
      [THREAD, 'a'.repeat(64)],
    )
    await plane.writeCheckpoint(
      rowOf({
        events: child.events,
        epoch,
        atSeq: 1,
        threadId: child.threadId,
        foldVersion: 'b'.repeat(64),
      }),
    )
    expect(await rowsOf({ plane, threadId: THREAD, foldVersion: 'a'.repeat(64) })).toEqual([])
    expect(await rowsOf({ plane, threadId: child.threadId, foldVersion: 'b'.repeat(64) })).toEqual([
      1,
    ])
  })

  const ageRowsOf = (args: { threadId: string }) =>
    testDb().pool.query(
      `UPDATE "public"."ThreadCheckpoint" SET "createdAt" = now() - interval '2 hours'
        WHERE "threadId" = $1`,
      [args.threadId],
    )

  it('never sweeps an aged input count, and never sweeps checkpoints while it writes one', async () => {
    const { plane, epoch, events } = await sealed()
    const child = await childWithEvents({ plane, epoch })
    const childRow = { events: child.events, epoch, atSeq: 1, threadId: child.threadId }
    await plane.writeCheckpoint(rowOf({ ...childRow, foldVersion: PENDING_INPUTS_FOLD }))
    await ageRowsOf({ threadId: child.threadId })
    await plane.writeCheckpoint(rowOf({ events, epoch, atSeq: 6 }))
    await ageRowsOf({ threadId: THREAD })
    await plane.writeCheckpoint(rowOf({ ...childRow, foldVersion: PENDING_INPUTS_FOLD }))

    expect(
      await rowsOf({ plane, threadId: child.threadId, foldVersion: PENDING_INPUTS_FOLD }),
    ).toEqual([1])
    expect(await rowsOf({ plane, threadId: THREAD, foldVersion: '1' })).toEqual([6])
  })

  it('keeps a stale-version row younger than the sweep age', async () => {
    const { plane, epoch, events } = await sealed()
    const child = await childWithEvents({ plane, epoch })
    await plane.writeCheckpoint(rowOf({ events, epoch, atSeq: 5, foldVersion: 'a'.repeat(64) }))
    await plane.writeCheckpoint(
      rowOf({
        events: child.events,
        epoch,
        atSeq: 1,
        threadId: child.threadId,
        foldVersion: 'b'.repeat(64),
      }),
    )
    expect(await rowsOf({ plane, threadId: THREAD, foldVersion: 'a'.repeat(64) })).toEqual([5])
  })

  it('answers a summary of many threads in one statement', async () => {
    const { plane } = await sealed()
    const counter = countQueries()
    await plane.readThreadSummaries({ threadIds: [THREAD], foldVersion: '1' })
    const statements = counter.stop()
    expect(statements.filter((statement) => /LATERAL/i.test(statement)).length).toBe(1)
  })
})
