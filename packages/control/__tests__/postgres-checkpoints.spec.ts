import { describe, expect, it } from 'bun:test'
import { chainHash, digestOf, toThreadId } from '@dltech/atlas-core'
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

describe('thread checkpoints (postgres)', () => {
  it('cascades the rows with their thread, as the event rows do', async () => {
    const { rows } = await testDb().pool.query(
      `SELECT confdeltype FROM pg_constraint WHERE conname = 'ThreadCheckpoint_threadId_fkey'`,
    )
    expect(rows.map((row) => row.confdeltype)).toEqual(['c'])
  })

  it('claims a record in a bounded number of statements', async () => {
    const { plane, epoch, events } = await sealed()
    for (const atSeq of [6, 8, 10]) await plane.writeCheckpoint(rowOf({ events, epoch, atSeq }))
    const counter = countQueries()
    const read = await plane.readCheckpoints({ threadId: THREAD, foldVersion: '1' })
    const statements = counter.stop()
    expect(read.rows.map((row) => row.atSeq)).toEqual([10, 8, 6])
    expect(statements.length).toBeLessThanOrEqual(8)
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
