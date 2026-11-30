import { describe, expect, it } from 'bun:test'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  chainHash,
  foldKeyOf,
  encodeHostState,
  foldHostState,
  initialHostState,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ERecordLoadPath } from '../record-load-meter'
import { RecordCache } from '../record-cache'
import { WindowNotLoadedError } from '../record-window'
import { AT, SESSION, THREAD, answered, appendTo, said } from './resume-fixtures'

const NO_VIEWS_KEY = foldKeyOf({ views: [] })

const openThread = async () => {
  const store = new InMemoryControlStore({ clock: () => AT })
  const plane = new ControlPlane({ store })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 1 })
  return { plane, store, epoch }
}

const transcript = (count: number): RecordEventBody[] =>
  Array.from({ length: count }, (_, index) =>
    index % 2 === 0 ? said(`ask ${index}`) : answered(`reply ${index}`),
  )

const rowOf = (args: { events: readonly RecordEvent[]; atSeq: number; foldVersion?: string }) => {
  const upTo = args.events.filter((event) => event.seq <= args.atSeq)
  const state = foldHostState({
    state: { ...initialHostState, threadId: THREAD },
    events: upTo,
  })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the test state is oversize')
  const at = upTo[upTo.length - 1] as RecordEvent
  return {
    threadId: THREAD as string,
    atSeq: args.atSeq,
    headHash: chainHash(at) as string,
    foldVersion: args.foldVersion ?? NO_VIEWS_KEY,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch: 1,
  }
}

const seeded = async (count: number, rowsAt: readonly number[]) => {
  const { plane, store, epoch } = await openThread()
  const { events } = await appendTo({ plane, epoch, bodies: transcript(count) })
  for (const atSeq of rowsAt) await plane.writeCheckpoint(rowOf({ events, atSeq }))
  return { plane, store, epoch, events }
}

const countReads = (plane: ControlPlane): { pages: () => number } => {
  let pages = 0
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    pages += 1
    return readEvents(params)
  }
  return { pages: () => pages }
}

const fullFold = async (plane: ControlPlane) =>
  (await RecordCache.load({ plane, threadId: THREAD, windowed: false })).hostState()

describe('RecordCache claimed from a checkpoint', () => {
  it('claims a row at the head with no suffix and the state of a full fold', async () => {
    const { plane } = await seeded(40, [40])
    const reads = countReads(plane)

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.path).toBe(ERecordLoadPath.Checkpoint)
    expect(report.checkpointAtSeq).toBe(40)
    expect(report.suffixEvents).toBe(0)
    expect(reads.pages()).toBeLessThanOrEqual(1)
    expect(cache.hostState()).toEqual(await fullFold(plane))
  })

  it('folds the suffix of a stale row and reaches the state of a full fold', async () => {
    const { plane } = await seeded(700, [100])

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.path).toBe(ERecordLoadPath.Checkpoint)
    expect(report.suffixEvents).toBe(600)
    expect(cache.hostState()).toEqual(await fullFold(plane))
    expect(cache.currentHead().seq).toBe(700)
    await cache.ready()
    expect(cache.windowEvents().at(-1)?.seq).toBe(700)
  })

  it('ignores rows of another fold version', async () => {
    const { plane } = await seeded(40, [40])
    const { report } = await RecordCache.loadMeasured({
      plane,
      threadId: THREAD,
      foldVersion: '99',
    })

    expect(report.path).toBe(ERecordLoadPath.Cold)
  })

  it('falls back to a full fold for a row whose digest no longer matches', async () => {
    const { plane, store, events } = await seeded(40, [])
    const row = rowOf({ events, atSeq: 30 })
    await store.transact((tx) =>
      tx.upsertCheckpoint({ ...row, state: row.state.replace('"atSeq":30', '"atSeq":31') }),
    )

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.path).toBe(ERecordLoadPath.Cold)
    expect(cache.hostState()).toEqual(await fullFold(plane))
  })

  it('never reads a row whose hash is not the event hash at its sequence', async () => {
    const { plane, store, events } = await seeded(40, [])
    await store.transact((tx) =>
      tx.upsertCheckpoint({ ...rowOf({ events, atSeq: 30 }), headHash: 'f'.repeat(64) }),
    )

    const { report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.path).toBe(ERecordLoadPath.Cold)
  })

  it('uses an older row when the suffix rewinds history below the newest row', async () => {
    const { plane, epoch } = await seeded(60, [20, 50])
    await appendTo({ plane, epoch, bodies: [{ type: 'history-rewound', toSeq: 30 }] })

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.path).toBe(ERecordLoadPath.CheckpointOlder)
    expect(report.checkpointAtSeq).toBe(20)
    expect(cache.hostState()).toEqual(await fullFold(plane))
  })

  it('does a full fold when no row sits below the rewind', async () => {
    const { plane, epoch } = await seeded(60, [50])
    await appendTo({ plane, epoch, bodies: [{ type: 'history-rewound', toSeq: 30 }] })

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.path).toBe(ERecordLoadPath.Cold)
    expect(cache.hostState()).toEqual(await fullFold(plane))
  })

  it('claims a thread with no row in full and marks the fold for a write', async () => {
    const { plane } = await seeded(10, [])

    const cache = await RecordCache.load({ plane, threadId: THREAD })

    expect(cache.loadedFromFold()).toBe(true)
    expect(cache.hostState().eventsFolded).toBe(10)
  })

  it('answers the claim before the window below the head is read and fills it after', async () => {
    const { plane, epoch } = await seeded(60, [60])
    const gate: { open?: () => void } = {}
    const held = new Promise<void>((resolve) => {
      gate.open = resolve
    })
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      if (params.visible) await held
      return readEvents(params)
    }

    const cache = await RecordCache.load({ plane, threadId: THREAD })
    expect(() => cache.windowEvents()).toThrow(WindowNotLoadedError)
    expect(cache.hostState().atSeq).toBe(60)

    const appended = await appendTo({ plane, epoch, bodies: [said('later')] })
    cache.extend({ events: appended.events, head: appended.head })
    expect(cache.tail(60).map((event) => event.seq)).toEqual([61])
    gate.open?.()
    await cache.ready()

    expect(cache.windowEvents().map((event) => event.seq)).toEqual(
      Array.from({ length: 61 }, (_, index) => index + 1),
    )
    expect(cache.visibleLoopEvents()).toHaveLength(61)
  })
})
