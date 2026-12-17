import { describe, expect, it } from 'bun:test'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  chainHash,
  encodeHostState,
  foldHostState,
  foldKeyOf,
  initialHostState,
  type PluginViewFold,
  type RecordEvent,
  type RecordEventBody,
  toCallId,
} from '@dltech/atlas-core'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { RecordCache } from '../record-cache'
import { THREAD, appendSpilled, appendTo, openThread, said, transcriptOf } from './resume-fixtures'

const NO_VIEWS_KEY = foldKeyOf({ views: [] })

class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

const rotatedThread = async () => {
  const { plane, epoch } = await openThread()
  const bodies: RecordEventBody[] = [
    ...transcriptOf(20),
    { type: 'rotated', handoff: 'carry on' },
    ...transcriptOf(4),
  ]
  const { events } = await appendTo({ plane, epoch, bodies })
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events })
  const encoded = encodeHostState(state)
  await plane.writeCheckpoint({
    threadId: THREAD as string,
    atSeq: events.length,
    headHash: chainHash(events[events.length - 1] as RecordEvent) as string,
    foldVersion: NO_VIEWS_KEY,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch,
  })
  return { plane, epoch, events }
}

const countReads = (plane: ControlPlane): { count: () => number } => {
  let reads = 0
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    reads += 1
    return readEvents(params)
  }
  return { count: () => reads }
}

const seqsOf = (events: readonly RecordEvent[] | undefined) => events?.map((event) => event.seq)

describe('the full history of a windowed record cache', () => {
  it('stays unknown until the window loads and the history below it is read', async () => {
    const { plane, events } = await rotatedThread()
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(cache.hydratedEvents()).toBeUndefined()
    await cache.ready()
    expect(cache.windowEvents()[0]?.seq).toBe(21)
    expect(cache.hydratedEvents()).toBeUndefined()

    const full = await cache.fullEvents()

    expect(seqsOf(full)).toEqual(seqsOf(events))
    expect(cache.hydratedEvents()).toBe(full)
  })

  it('reads the history below the window once for concurrent and later callers', async () => {
    const { plane } = await rotatedThread()
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    await cache.ready()
    const reads = countReads(plane)

    const [first, second] = await Promise.all([cache.fullEvents(), cache.fullEvents()])
    const afterFirst = reads.count()
    const third = await cache.fullEvents()

    expect(afterFirst).toBeGreaterThan(0)
    expect(second).toBe(first)
    expect(third).toBe(first)
    expect(reads.count()).toBe(afterFirst)
  })

  it('appends extended events to the hydrated history without reading again', async () => {
    const { plane, epoch, events } = await rotatedThread()
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    await cache.fullEvents()
    const reads = countReads(plane)

    const more = await appendTo({ plane, epoch, bodies: [said('more')] })
    cache.extend({ events: more.events, head: more.head })

    expect(seqsOf(await cache.fullEvents())).toEqual(seqsOf([...events, ...more.events]))
    expect(seqsOf(cache.hydratedEvents())).toEqual(seqsOf([...events, ...more.events]))
    expect(reads.count()).toBe(0)
  })

  it('forgets the hydrated history when an edit reloads the record', async () => {
    const { plane, epoch, events } = await rotatedThread()
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    await cache.fullEvents()

    const rewound = await appendTo({
      plane,
      epoch,
      bodies: [{ type: 'history-rewound', toSeq: events.length - 2 }],
    })
    cache.extend({ events: rewound.events, head: rewound.head })
    await cache.reloadAfterEdit()
    expect(cache.hydratedEvents()).toBeUndefined()
    const reads = countReads(plane)

    const full = await cache.fullEvents()

    expect(reads.count()).toBeGreaterThan(0)
    expect(full[0]?.seq).toBe(1)
    expect(full[full.length - 1]?.type).toBe('history-rewound')
  })

  it('starts over when a reload lands while the history below the window is read', async () => {
    const { plane, epoch } = await rotatedThread()
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    await cache.ready()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let held = false
    let armed = false
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      if (armed && !held) {
        held = true
        await gate
      }
      return readEvents(params)
    }

    armed = true
    const hydrating = cache.fullEvents()
    const rewound = await appendTo({
      plane,
      epoch,
      bodies: [{ type: 'history-rewound', toSeq: 5 }],
    })
    cache.extend({ events: rewound.events, head: rewound.head })
    await cache.reloadAfterEdit()
    release()
    const full = await hydrating

    const seqs = seqsOf(full) ?? []
    expect(held).toBe(true)
    expect(new Set(seqs).size).toBe(seqs.length)
    expect(seqs).toEqual(seqsOf(cache.hydratedEvents()) ?? [])
  })
})

describe('the fold version of a record cache', () => {
  const view: PluginViewFold<number> = {
    name: 'counted',
    initial: 0,
    fold: (state) => state + 1,
  }

  it('uses the given fold version over the views', async () => {
    const { plane } = await openThread()
    const cache = new RecordCache({ plane, threadId: THREAD, foldVersion: 'pinned', views: [view] })
    expect(cache.foldVersion()).toBe('pinned')
  })

  it('keys a cache without views like an empty view list', async () => {
    const { plane } = await openThread()
    expect(new RecordCache({ plane, threadId: THREAD }).foldVersion()).toBe(NO_VIEWS_KEY)
    expect(new RecordCache({ plane, threadId: THREAD, views: [] }).foldVersion()).toBe(NO_VIEWS_KEY)
  })

  it('keys a cache with views by those views', async () => {
    const { plane } = await openThread()
    const cache = new RecordCache({ plane, threadId: THREAD, views: [view] })
    expect(cache.foldVersion()).toBe(foldKeyOf({ views: [view] }))
    expect(cache.foldVersion()).not.toBe(NO_VIEWS_KEY)
  })
})

describe('the model context load log', () => {
  it('logs the blob values a claim fetched, and nothing when it fetched none', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: [said('plain')] })
    const quiet = new CollectingLog()
    await RecordCache.loadMeasured({ plane, threadId: THREAD, log: quiet })
    await appendSpilled({
      plane,
      epoch,
      body: {
        type: 'tool-result',
        callId: toCallId('call-1'),
        name: 'bash',
        output: { text: 'y'.repeat(4_000) },
      },
      thresholdBytes: 100,
    })
    const log = new CollectingLog()

    await RecordCache.loadMeasured({ plane, threadId: THREAD, log })

    const blobsOf = (entries: readonly LogEntry[]) =>
      entries.filter((entry) => entry.message === 'resolved blob values into the record cache')
    expect(blobsOf(quiet.entries)).toEqual([])
    const [fetched] = blobsOf(log.entries)
    expect(fetched?.data?.blobs).toBe(1)
    expect(fetched?.data?.bytes).toBeGreaterThan(4_000)
  })
  it('rounds the laps and carries the read cost', async () => {
    const { plane } = await rotatedThread()
    const log = new CollectingLog()
    let tick = 0
    const now = () => {
      tick += 0.37
      return tick
    }
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD, log, now })

    await cache.loopsReady()

    const loaded = log.entries.find((entry) => entry.message === 'loaded the model context')
    expect(loaded?.source).toBe('holder.record')
    const data = loaded?.data ?? {}
    expect(Object.keys(data).sort()).toEqual(
      [
        'loadMs',
        'prependMs',
        'events',
        'pages',
        'readMs',
        'decodeMs',
        'blobMs',
        'blobs',
        'blobBytes',
      ].sort(),
    )
    expect(Number.isInteger(data.loadMs)).toBe(true)
    expect(Number.isInteger(data.prependMs)).toBe(true)
  })
})
