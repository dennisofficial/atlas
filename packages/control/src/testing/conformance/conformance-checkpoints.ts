import { beforeEach, describe, expect, it } from 'bun:test'
import {
  chainHash,
  digestOf,
  PENDING_INPUTS_FOLD,
  toThreadId,
  type RecordEvent,
} from '@dltech/atlas-core'

import { ECheckpointRefusal } from '../../checkpoint-ops'
import { UnknownThreadError } from '../../errors'
import type { CheckpointWrite } from '../../port'
import type { ConformanceParams } from './conformance'
import {
  appendBodies,
  makeHarness,
  mint,
  said,
  seedGranted,
  SESSION,
  THREAD,
  type Harness,
} from './support'

const VERSION = '1'

const CHILD = toThreadId('thread-child')

export function describeControlPlaneCheckpoints(params: ConformanceParams): void {
  describe(`ControlPlane checkpoints (${params.name})`, () => {
    let harness: Harness
    let epoch: number
    let events: RecordEvent[]

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      epoch = await seedGranted(harness)
      events = (
        await appendBodies({
          harness,
          epoch,
          bodies: Array.from({ length: 20 }, (_, index) => said(`m${index}`)),
        })
      ).events
    })

    const rowAt = (atSeq: number, overrides: Partial<CheckpointWrite> = {}): CheckpointWrite => {
      const state = JSON.stringify({ at: atSeq })
      const event = events[atSeq - 1]
      return {
        threadId: THREAD,
        atSeq,
        headHash: event === undefined ? 'f'.repeat(64) : chainHash(event),
        foldVersion: VERSION,
        digest: digestOf(state),
        state,
        stateBytes: state.length,
        eventsFolded: atSeq,
        pendingInputs: 0,
        owesEnding: false,
        epoch,
        ...overrides,
      }
    }

    const write = (atSeq: number, overrides: Partial<CheckpointWrite> = {}) =>
      harness.plane.writeCheckpoint(rowAt(atSeq, overrides))

    const readRows = async (foldVersion: string) => {
      const read = await params
        .makeStore()
        .readCheckpoints({ threadId: THREAD, foldVersion, limit: 10 })
      return read?.rows ?? []
    }

    it('reads back what it wrote with the head and the visibility', async () => {
      expect(await write(10)).toEqual({ written: true })
      const read = await harness.plane.readCheckpoints({ threadId: THREAD, foldVersion: VERSION })
      expect(read.head.seq).toBe(20)
      expect(typeof read.visibility).toBe('string')
      expect(read.rows.map((row) => row.atSeq)).toEqual([10])
      expect(read.rows[0]).not.toHaveProperty('state')
      const row = await harness.plane.readCheckpoint({
        threadId: THREAD,
        foldVersion: VERSION,
        atSeq: 10,
      })
      expect(row?.state).toBe(JSON.stringify({ at: 10 }))
      expect(row?.digest).toBe(read.rows[0]?.digest)
    })

    it('hands the newest row out with its state and the others as headers', async () => {
      await write(10)
      await write(12)
      const read = await harness.plane.readCheckpoints({ threadId: THREAD, foldVersion: VERSION })
      expect(read.rows.map((row) => row.atSeq)).toEqual([12, 10])
      expect(read.rows.some((row) => 'state' in row)).toBe(false)
      expect(read.newest).toEqual(
        await harness.plane.readCheckpoint({ threadId: THREAD, foldVersion: VERSION, atSeq: 12 }),
      )
      expect(read.newest?.state).toBe(JSON.stringify({ at: 12 }))
    })

    it('answers the head of a thread without a row and refuses an unknown thread', async () => {
      const read = await harness.plane.readCheckpoints({ threadId: THREAD, foldVersion: VERSION })
      expect(read).toMatchObject({
        head: await harness.plane.head({ threadId: THREAD }),
        rows: [],
      })
      expect(read.newest).toBeUndefined()
      await expect(
        harness.plane.readCheckpoints({ threadId: 'missing', foldVersion: VERSION }),
      ).rejects.toBeInstanceOf(UnknownThreadError)
    })

    it('reads no row at a sequence or fold version it never wrote', async () => {
      await write(10)
      const key = { threadId: THREAD, foldVersion: VERSION, atSeq: 10 }
      expect(await harness.plane.readCheckpoint({ ...key, atSeq: 11 })).toBeUndefined()
      expect(await harness.plane.readCheckpoint({ ...key, foldVersion: '2' })).toBeUndefined()
    })

    it('reads nothing for another fold version', async () => {
      await write(10)
      const read = await harness.plane.readCheckpoints({ threadId: THREAD, foldVersion: '2' })
      expect(read.rows).toEqual([])
    })

    it('never lets an older row replace a newer one', async () => {
      await write(12)
      expect(await write(8)).toEqual({ written: false })
      expect((await readRows(VERSION)).map((row) => row.atSeq)).toEqual([12])
    })

    it('replaces a row at the same sequence', async () => {
      await write(10)
      expect(await write(10, { eventsFolded: 99 })).toEqual({ written: true })
      expect((await readRows(VERSION)).map((row) => row.eventsFolded)).toEqual([99])
    })

    it('refuses a row whose hash is not the event hash at its sequence', async () => {
      expect(await write(10, { headHash: 'f'.repeat(64) })).toEqual({
        written: false,
        refusal: ECheckpointRefusal.HashMismatch,
      })
      expect(await write(25)).toEqual({ written: false, refusal: ECheckpointRefusal.AheadOfHead })
      expect(await readRows(VERSION)).toEqual([])
    })

    it('reads back a valid state above a megabyte in full', async () => {
      const state = 'x'.repeat(1024 * 1024 + 1)
      const outcome = await write(10, {
        state,
        digest: digestOf(state),
        stateBytes: state.length,
      })
      expect(outcome).toEqual({ written: true })
      const row = await harness.plane.readCheckpoint({
        threadId: THREAD,
        foldVersion: VERSION,
        atSeq: 10,
      })
      expect(row?.state).toBe(state)
      expect(row?.stateBytes).toBe(state.length)
    })

    it('refuses a state that does not match its digest', async () => {
      expect(await write(10, { digest: 'a'.repeat(64) })).toEqual({
        written: false,
        refusal: ECheckpointRefusal.DigestMismatch,
      })
    })

    it('keeps the three newest rows and one deep row', async () => {
      const long = await appendBodies({
        harness,
        epoch,
        bodies: Array.from({ length: 1500 }, (_, index) => said(`n${index}`)),
      })
      events = [...events, ...long.events]
      for (const seq of [10, 600, 700, 1400, 1500]) await write(seq)
      expect((await readRows(VERSION)).map((row) => row.atSeq)).toEqual([1500, 1400, 700, 10])
      const read = await harness.plane.readCheckpoints({ threadId: THREAD, foldVersion: VERSION })
      expect(read.rows.map((row) => row.atSeq)).toEqual([1500, 1400, 700])
    })

    it('deletes the rows of every other fold version', async () => {
      await write(5, { foldVersion: 'a'.repeat(64) })
      await write(6, { foldVersion: 'b'.repeat(64) })
      await write(7, { foldVersion: VERSION })
      expect(await readRows('a'.repeat(64))).toEqual([])
      expect(await readRows('b'.repeat(64))).toEqual([])
      expect((await readRows(VERSION)).map((row) => row.atSeq)).toEqual([7])
    })

    it('keeps a fresh row of a version no thread writes any more', async () => {
      await harness.plane.createThread({ threadId: CHILD, sessionId: SESSION })
      const head = await harness.plane.head({ threadId: CHILD })
      const childEvents = mint({ bodies: [said('c0')], epoch, from: head, threadId: CHILD })
      const appended = await harness.plane.append({
        threadId: CHILD,
        epoch,
        events: childEvents,
      })
      if (!appended.ok) throw new Error('append refused')
      await write(5, { foldVersion: 'a'.repeat(64) })
      const event = childEvents[0]
      if (event === undefined) throw new Error('no such event')
      const state = JSON.stringify({ at: 1 })
      await harness.plane.writeCheckpoint({
        threadId: CHILD,
        atSeq: 1,
        headHash: chainHash(event),
        foldVersion: VERSION,
        digest: digestOf(state),
        state,
        stateBytes: state.length,
        eventsFolded: 1,
        pendingInputs: 0,
        owesEnding: false,
        epoch,
      })
      expect((await readRows('a'.repeat(64))).map((row) => row.atSeq)).toEqual([5])
      const child = await harness.plane.readCheckpoints({ threadId: CHILD, foldVersion: VERSION })
      expect(child.rows.map((row) => row.atSeq)).toEqual([1])
    })

    it('summarises fresh and stale rows and a thread without one', async () => {
      await harness.plane.createThread({ threadId: CHILD, sessionId: SESSION })
      await write(20, { pendingInputs: 2, owesEnding: true })
      const summaries = await harness.plane.readThreadSummaries({
        threadIds: [THREAD, CHILD, 'missing'],
        foldVersion: VERSION,
      })
      const byId = new Map(summaries.map((summary) => [summary.threadId, summary]))
      const main = byId.get(THREAD)
      expect(main?.checkpoint).toMatchObject({
        atSeq: main?.headSeq,
        headHash: main?.headHash,
        pendingInputs: 2,
        owesEnding: true,
      })
      expect(byId.get(CHILD)).toMatchObject({ headSeq: 0 })
      expect(byId.get(CHILD)?.checkpoint).toBeUndefined()
      expect(byId.has('missing')).toBe(false)
      await appendBodies({ harness, epoch, bodies: [said('later')] })
      const stale = await harness.plane.readThreadSummaries({
        threadIds: [THREAD],
        foldVersion: VERSION,
      })
      expect(stale[0]?.headSeq).toBe(21)
      expect(stale[0]?.checkpoint?.atSeq).toBe(20)
      const other = await harness.plane.readThreadSummaries({
        threadIds: [THREAD],
        foldVersion: '2',
      })
      expect(other[0]?.checkpoint).toBeUndefined()
    })

    const countInputs = (atSeq: number, pendingInputs: number) =>
      write(atSeq, { foldVersion: PENDING_INPUTS_FOLD, pendingInputs })

    const summaryOf = async (foldVersion: string) =>
      (await harness.plane.readThreadSummaries({ threadIds: [THREAD], foldVersion }))[0]

    it('answers the counted inputs of a thread under every fold version', async () => {
      expect((await summaryOf(VERSION))?.inputs).toBeUndefined()
      await countInputs(20, 0)
      const head = events[19]
      if (head === undefined) throw new Error('no such event')
      const counted = { atSeq: 20, headHash: chainHash(head), pendingInputs: 0 }
      expect((await summaryOf(VERSION))?.inputs).toEqual(counted)
      expect((await summaryOf('2'))?.inputs).toEqual(counted)
      expect((await summaryOf(VERSION))?.checkpoint).toBeUndefined()
    })

    it('keeps the input count and the checkpoints of a thread apart', async () => {
      await write(10)
      await write(12)
      await countInputs(15, 1)
      await countInputs(18, 2)
      expect((await readRows(VERSION)).map((row) => row.atSeq)).toEqual([12, 10])
      expect((await readRows(PENDING_INPUTS_FOLD)).map((row) => row.atSeq)).toEqual([18])
      await write(20, { foldVersion: 'b'.repeat(64) })
      expect(await readRows(VERSION)).toEqual([])
      expect((await summaryOf(VERSION))?.inputs).toMatchObject({ atSeq: 18, pendingInputs: 2 })
    })

    it('lists each thread with an unconsumed inbox row once', async () => {
      await harness.plane.createThread({ threadId: CHILD, sessionId: SESSION })
      expect(await harness.plane.queuedThreadIds({ sessionId: SESSION })).toEqual([])
      const payload = '{"text":"a","via":"operator"}'
      await harness.plane.post({ sessionId: SESSION, kind: 'user', payload, threadId: CHILD })
      await harness.plane.post({ sessionId: SESSION, kind: 'user', payload, threadId: CHILD })
      await harness.plane.post({ sessionId: SESSION, kind: 'user', payload })
      expect(await harness.plane.queuedThreadIds({ sessionId: SESSION })).toEqual([CHILD])
    })
  })
}
