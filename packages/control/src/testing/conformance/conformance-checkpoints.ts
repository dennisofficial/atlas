import { beforeEach, describe, expect, it } from 'bun:test'
import {
  chainHash,
  digestOf,
  MAX_CHECKPOINT_BYTES,
  toThreadId,
  type RecordEvent,
} from '@dltech/atlas-core'

import { ECheckpointRefusal } from '../../checkpoint-ops'
import type { CheckpointWrite } from '../../port'
import type { ConformanceParams } from './conformance'
import {
  appendBodies,
  makeHarness,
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

    const readRows = (foldVersion: string) =>
      params
        .makeStore()
        .transact((tx) => tx.readCheckpointRows({ threadId: THREAD, foldVersion, limit: 10 }))

    it('reads back what it wrote with the head and the visibility', async () => {
      expect(await write(10)).toEqual({ written: true })
      const read = await harness.plane.readCheckpoints({ threadId: THREAD, foldVersion: VERSION })
      expect(read.head.seq).toBe(20)
      expect(typeof read.visibility).toBe('string')
      expect(read.rows.map((row) => row.atSeq)).toEqual([10])
      expect(read.rows[0]?.state).toBe(JSON.stringify({ at: 10 }))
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

    it('refuses a state above the byte limit', async () => {
      const state = 'x'.repeat(MAX_CHECKPOINT_BYTES + 1)
      const outcome = await write(10, { state, digest: digestOf(state), stateBytes: state.length })
      expect(outcome).toEqual({ written: false, refusal: ECheckpointRefusal.Oversize })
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

    it('deletes rows of a lower fold version and keeps a higher one', async () => {
      await write(5, { foldVersion: '1' })
      await write(6, { foldVersion: '3' })
      await write(7, { foldVersion: '2' })
      expect(await readRows('1')).toEqual([])
      expect((await readRows('2')).length).toBe(1)
      expect((await readRows('3')).length).toBe(1)
    })

    it('keeps two fold versions at the same sequence', async () => {
      await write(5, { foldVersion: '3' })
      await write(5, { foldVersion: '2' })
      expect((await readRows('2')).map((row) => row.atSeq)).toEqual([5])
      expect((await readRows('3')).map((row) => row.atSeq)).toEqual([5])
    })

    it('deletes rows of the same core version with other plugin views', async () => {
      await write(5, { foldVersion: '2:mcp@1' })
      await write(6, { foldVersion: '2:mcp@2' })
      expect(await readRows('2:mcp@1')).toEqual([])
      expect((await readRows('2:mcp@2')).length).toBe(1)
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
