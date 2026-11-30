import { describe, expect, it } from 'bun:test'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  chainHash,
  encodeHostState,
  foldHostState,
  initialHostState,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { DEFAULT_FOLD_VERSION, RecordCache } from '../record-cache'
import { WindowNotLoadedError } from '../record-window'
import { THREAD, answered, appendTo, openThread, said } from './resume-fixtures'

class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

const transcript = (count: number): RecordEventBody[] =>
  Array.from({ length: count }, (_, index) =>
    index % 2 === 0 ? said(`ask ${index}`) : answered(`reply ${index}`),
  )

const seededAtHead = async (count: number) => {
  const { plane, epoch } = await openThread()
  const { events } = await appendTo({ plane, epoch, bodies: transcript(count) })
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the test state is oversize')
  await plane.writeCheckpoint({
    threadId: THREAD as string,
    atSeq: count,
    headHash: chainHash(events[count - 1] as RecordEvent) as string,
    foldVersion: DEFAULT_FOLD_VERSION,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch,
  })
  return plane
}

const readsOf = (plane: ControlPlane): { holderReads: () => number; reads: () => number } => {
  let reads = 0
  let holderReads = 0
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    reads += 1
    if (params.hiddenTypes !== undefined) holderReads += 1
    return readEvents(params)
  }
  return { reads: () => reads, holderReads: () => holderReads }
}

describe('the model context of a claimed record', () => {
  it('is ready from the visible range alone, without the holder events below the head', async () => {
    const plane = await seededAtHead(40)
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    const reads = readsOf(plane)

    await cache.loopsReady()

    expect(cache.visibleLoopEvents()).toHaveLength(40)
    expect(reads.reads()).toBeGreaterThan(0)
    expect(reads.holderReads()).toBe(0)
    expect(() => cache.windowEvents()).toThrow(WindowNotLoadedError)
  })

  it('does not load the context twice when the whole window is read afterwards', async () => {
    const plane = await seededAtHead(40)
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    await cache.loopsReady()
    await cache.ready()

    expect(cache.visibleLoopEvents()).toHaveLength(40)
    expect(cache.windowEvents()).toHaveLength(40)
  })

  it('takes its events from the whole window when that was read first', async () => {
    const plane = await seededAtHead(40)
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    await cache.ready()
    const reads = readsOf(plane)
    await cache.loopsReady()

    expect(reads.reads()).toBe(0)
    expect(cache.visibleLoopEvents()).toHaveLength(40)
  })

  it('logs what loading the model context cost once it is loaded', async () => {
    const plane = await seededAtHead(40)
    const log = new CollectingLog()
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD, log })

    await cache.loopsReady()

    const loaded = log.entries.find((entry) => entry.message === 'loaded the model context')
    expect(loaded?.data).toMatchObject({ events: 40, pages: 1 })
    expect(Object.keys(loaded?.data ?? {})).toEqual(
      expect.arrayContaining(['loadMs', 'prependMs', 'readMs', 'decodeMs', 'blobMs']),
    )
  })
})
