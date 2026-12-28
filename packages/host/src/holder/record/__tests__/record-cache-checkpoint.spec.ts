import { describe, expect, it } from 'bun:test'
import { ControlPlane } from '@dltech/atlas-control'
import {
  ECompactionAnchor,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  isVisible,
  rotationProjection,
  type RecordEvent,
} from '@dltech/atlas-core'

import { ERecordLoadPath } from '../record-load-meter'
import { RecordCache } from '../record-cache'
import { WindowNotLoadedError } from '../record-window'
import { openThread, rowOf, seeded } from './checkpoint-fixtures'
import { THREAD, appendTo, said } from './resume-fixtures'

const countReads = (plane: ControlPlane): { pages: () => number } => {
  let pages = 0
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    pages += 1
    return readEvents(params)
  }
  return { pages: () => pages }
}

const countStateReads = (plane: ControlPlane): { atSeqs: number[] } => {
  const atSeqs: number[] = []
  const readCheckpoint = plane.readCheckpoint.bind(plane)
  plane.readCheckpoint = (key) => {
    atSeqs.push(key.atSeq)
    return readCheckpoint(key)
  }
  return { atSeqs }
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

  it('keeps an earlier summary marker visible when it takes over from a checkpoint', async () => {
    const { plane, epoch } = await openThread()
    const marker = {
      type: 'history-summarised' as const,
      fromSeq: 1,
      throughSeq: 1,
      anchor: ECompactionAnchor.Prefix,
      summary: 'the first summary',
      auto: true,
    }
    const { events } = await appendTo({
      plane,
      epoch,
      bodies: [
        said('a'),
        said('b'),
        marker,
        said('c'),
        said('d'),
        {
          type: 'history-summarised' as const,
          fromSeq: 1,
          throughSeq: 4,
          anchor: ECompactionAnchor.Prefix,
          summary: 'the second summary',
          auto: true,
        },
        said('e'),
      ],
    })
    await plane.writeCheckpoint(rowOf({ events, atSeq: 6 }))

    const first = await RecordCache.load({ plane, threadId: THREAD, windowed: false })
    const reloaded = await RecordCache.load({ plane, threadId: THREAD, windowed: false })

    expect(first.hostState().visibility.spans).toEqual((await fullFold(plane)).visibility.spans)
    expect(reloaded.hostState().visibility.spans).toEqual(first.hostState().visibility.spans)
    expect(isVisible(first.hostState().visibility, events[2] as RecordEvent)).toBe(true)
  })

  it('restores a large operator question beside the brief without loading the old window', async () => {
    const { plane, epoch } = await openThread()
    const question = 'check these results '.repeat(500)
    const { events } = await appendTo({
      plane,
      epoch,
      bodies: [
        { type: 'turn-started', turnId: 't', cause: ETurnCause.Input },
        said(question),
        said('and subscriptions?'),
        { type: 'rotated', handoff: 'waiting for the key' },
        {
          type: 'turn-ended',
          turnId: 't',
          outcome: ETurnOutcome.Completed,
          by: ETurnEndedBy.Agent,
        },
        said('new question'),
      ],
    })
    const row = rowOf({ events, atSeq: events.length })
    expect(row.state).not.toContain(question)
    await plane.writeCheckpoint(row)
    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    expect(report.path).toBe(ERecordLoadPath.Checkpoint)
    await cache.loopsReady()
    expect(cache.visibleLoopEvents()[0]?.type).toBe('rotated')
    const projection = rotationProjection({
      events: cache.visibleLoopEvents(),
      turn: cache.hostState().turn,
    })
    expect(
      projection.events.map((event) => (event.type === 'user-said' ? event.text : event.type)),
    ).toEqual(['rotated', 'new question', 'and subscriptions?'])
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

  it('reads the state of the newest row only when that row claims', async () => {
    const { plane } = await seeded(40, [20, 30, 40])
    const states = countStateReads(plane)

    const { report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.checkpointAtSeq).toBe(40)
    expect(states.atSeqs).toEqual([])
  })

  it('reads the state of an older row only after the newer one fails', async () => {
    const { plane, epoch } = await seeded(60, [20, 50])
    await appendTo({ plane, epoch, bodies: [{ type: 'history-rewound', toSeq: 30 }] })
    const states = countStateReads(plane)

    await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(states.atSeqs).toEqual([20])
  })

  it('does a full fold when an older row is pruned between its header and its state', async () => {
    const { plane, epoch } = await seeded(60, [20, 50])
    await appendTo({ plane, epoch, bodies: [{ type: 'history-rewound', toSeq: 30 }] })
    plane.readCheckpoint = async () => undefined

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(report.path).toBe(ERecordLoadPath.Cold)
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
