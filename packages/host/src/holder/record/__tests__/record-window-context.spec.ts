import { describe, expect, it } from 'bun:test'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  chainHash,
  foldKeyOf,
  defaultRules,
  assemble,
  EMPTY_PROMPT,
  visibleLoopEvents,
  toThreadId,
  encodeHostState,
  foldHostState,
  initialHostState,
  type Event,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { ECompactionAnchor } from '@dltech/atlas-core'

import { RecordCache } from '../record-cache'
import { WindowNotLoadedError } from '../record-window'
import { THREAD, answered, appendTo, openThread, said } from './resume-fixtures'

const NO_VIEWS_KEY = foldKeyOf({ views: [] })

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

const seededAtHead = async (count: number) => (await seededWith(transcript(count))).plane

const seededWith = async (bodies: readonly RecordEventBody[]) => {
  const count = bodies.length
  const { plane, epoch } = await openThread()
  const { events } = await appendTo({ plane, epoch, bodies })
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events })
  const encoded = encodeHostState(state)
  await plane.writeCheckpoint({
    threadId: THREAD as string,
    atSeq: count,
    headHash: chainHash(events[count - 1] as RecordEvent) as string,
    foldVersion: NO_VIEWS_KEY,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch,
  })
  return { plane, events }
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
    const reads = readsOf(plane)
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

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

  it('hands the loop the same events and the same assembled prompt as the whole log would', async () => {
    const heavy = { tools: 'x'.repeat(5_000) }
    const { plane } = await seededWith([
      said('one'),
      answered('reply one'),
      { type: 'resource-loaded', resource: 'mcp-tools', fingerprint: 'a', value: heavy },
      { type: 'fact-recorded', key: 'k', kind: 'note' },
      said('two'),
      answered('reply two'),
      { type: 'resource-loaded', resource: 'mcp-tools', fingerprint: 'b', value: heavy },
      said('three'),
      answered('reply three'),
      { type: 'history-rewound', toSeq: 5 },
      said('four'),
      answered('reply four'),
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 5,
        anchor: ECompactionAnchor.Prefix,
        summary: 'one and two',
      },
      { type: 'fact-recorded', key: 'k2', kind: 'note' },
      said('five'),
    ])
    const reads = readsOf(plane)
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    const whole = await plane.readEvents({
      threadId: THREAD,
      afterSeq: 0,
      limit: 1000,
      visible: false,
    })

    await cache.loopsReady()

    const promptOf = (loop: readonly Event[]) =>
      assemble({
        rules: defaultRules({ prompt: () => EMPTY_PROMPT, launchDirectory: '/w' }),
        ctx: {
          events: loop,
          threadId: toThreadId(THREAD),
          step: 0,
          provider: { id: 'fixture', modelId: 'fixture-model' },
        },
      }).assembled
    expect(reads.reads()).toBeGreaterThan(0)
    expect(JSON.stringify(cache.visibleLoopEvents())).toBe(
      JSON.stringify(visibleLoopEvents(whole.events)),
    )
    expect(JSON.stringify(promptOf(cache.visibleLoopEvents()))).toBe(
      JSON.stringify(promptOf(visibleLoopEvents(whole.events))),
    )
  })

  it('reads a long context in parallel slices and keeps it in order', async () => {
    const plane = await seededAtHead(600)
    const readEvents = plane.readEvents.bind(plane)
    let inFlight = 0
    let mostInFlight = 0
    plane.readEvents = async (params) => {
      inFlight += 1
      mostInFlight = Math.max(mostInFlight, inFlight)
      try {
        return await readEvents(params)
      } finally {
        inFlight -= 1
      }
    }
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    await cache.loopsReady()

    expect(mostInFlight).toBe(3)
    expect(cache.visibleLoopEvents()).toHaveLength(600)
    expect(cache.visibleLoopEvents().map((event) => event.seq)).toEqual(
      Array.from({ length: 600 }, (_, index) => index + 1),
    )
  })

  it('reads the events after a long summary in parallel slices and keeps them in order', async () => {
    const { plane, events } = await seededWith([
      ...transcript(1_500),
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 1_000,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the first thousand',
      },
    ])
    const asked: { afterSeq: number; throughSeq: number | undefined }[] = []
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = (params) => {
      asked.push({ afterSeq: params.afterSeq, throughSeq: params.throughSeq })
      return readEvents(params)
    }
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    await cache.loopsReady()

    expect(asked).toEqual([
      { afterSeq: 0, throughSeq: 1_000 },
      { afterSeq: 1_000, throughSeq: 1_167 },
      { afterSeq: 1_167, throughSeq: 1_334 },
      { afterSeq: 1_334, throughSeq: 1_501 },
    ])
    expect(cache.visibleLoopEvents()).toEqual(visibleLoopEvents(events))
  })

  it('does not read the record-only events the loop would drop', async () => {
    const { plane } = await seededWith([
      said('one'),
      { type: 'resource-loaded', resource: 'mcp-tools', fingerprint: 'a', value: { n: 1 } },
      answered('reply one'),
    ])
    const read: string[] = []
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      const page = await readEvents(params)
      const decoded = page.decodeLater?.() ?? page.events
      read.push(...decoded.map((event) => event.type))
      return page
    }
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    await cache.loopsReady()

    expect(read).toEqual(['user-said', 'assistant-said'])
  })
})
