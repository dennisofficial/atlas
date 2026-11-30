import { describe, expect, it } from 'bun:test'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  chainHash,
  foldKeyOf,
  ECompactionAnchor,
  encodeHostState,
  foldHostState,
  initialHostState,
  type RecordEvent,
  type RecordEventBody,
  toCallId,
} from '@dltech/atlas-core'

import { RecordCache } from '../record-cache'
import { CLAIM_PAGE_BYTES, CLAIM_PAGE_EVENTS } from '../record-claim'
import { THREAD, answered, appendTo, openThread, said } from './resume-fixtures'

const NO_VIEWS_KEY = foldKeyOf({ views: [] })

const transcript = (count: number): RecordEventBody[] =>
  Array.from({ length: count }, (_, index) =>
    index % 2 === 0 ? said(`ask ${index}`) : answered(`reply ${index}`),
  )

const rowAt = (args: { events: readonly RecordEvent[]; atSeq: number }) => {
  const upTo = args.events.filter((event) => event.seq <= args.atSeq)
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events: upTo })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the test state is oversize')
  return {
    threadId: THREAD as string,
    atSeq: args.atSeq,
    headHash: chainHash(upTo[upTo.length - 1] as RecordEvent) as string,
    foldVersion: NO_VIEWS_KEY,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch: 1,
  }
}

type ReadCall = { afterSeq: number; limit: number; maxBytes: number | undefined }

const recordReads = (plane: ControlPlane): ReadCall[] => {
  const calls: ReadCall[] = []
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    calls.push({ afterSeq: params.afterSeq, limit: params.limit, maxBytes: params.maxBytes })
    return readEvents(params)
  }
  return calls
}

const countLoopTurns = (): { stop(): number } => {
  let turns = 0
  let running = true
  const tick = (): void => {
    if (!running) return
    turns += 1
    setImmediate(tick)
  }
  setImmediate(tick)
  return {
    stop: () => {
      running = false
      return turns
    },
  }
}

describe('the record claim keeps its work in slices', () => {
  it('reads a long suffix in bounded pages and lets the event loop run between them', async () => {
    const { plane, epoch } = await openThread()
    const { events } = await appendTo({ plane, epoch, bodies: transcript(1300) })
    await plane.writeCheckpoint(rowAt({ events, atSeq: 100 }))
    const reads = recordReads(plane)
    const loop = countLoopTurns()

    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(loop.stop()).toBeGreaterThanOrEqual(4)
    expect(Math.max(...reads.map((read) => read.limit))).toBeLessThanOrEqual(CLAIM_PAGE_EVENTS)
    expect(cache.currentHead().seq).toBe(1300)
  })

  it('reads events with large bodies in pages bounded by bytes', async () => {
    const { plane, epoch } = await openThread()
    const heavy = (index: number): RecordEventBody => answered(`${index} ${'x'.repeat(200_000)}`)
    const { events } = await appendTo({
      plane,
      epoch,
      bodies: Array.from({ length: 24 }, (_, index) => heavy(index)),
    })
    await plane.writeCheckpoint(rowAt({ events, atSeq: 4 }))
    const reads = recordReads(plane)

    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(cache.currentHead().seq).toBe(24)
    expect(reads.length).toBeGreaterThan(3)
    expect(reads.every((read) => read.maxBytes === CLAIM_PAGE_BYTES)).toBe(true)
  })

  it('folds a long log with history edits exactly as one pass over it does', async () => {
    const { plane, epoch } = await openThread()
    const bodies: RecordEventBody[] = [
      said('start'),
      {
        type: 'tool-called',
        callId: toCallId('call-1'),
        name: 'bash',
        input: { command: 'ls' },
        ordinal: 0,
      },
      ...transcript(1100),
      { type: 'tool-result', callId: toCallId('call-1'), name: 'bash', output: { stdout: 'ok' } },
      {
        type: 'history-summarised',
        fromSeq: 2,
        throughSeq: 1103,
        anchor: ECompactionAnchor.Prefix,
        summary: 's',
      },
      ...transcript(10),
    ]
    const { events } = await appendTo({ plane, epoch, bodies })
    const oneShot = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events })

    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD, windowed: false })

    expect(oneShot.loop.state.pending).toEqual([])
    expect(cache.hostState().loop.state.pending).toEqual([])
    expect(encodeHostState(cache.hostState())).toEqual(encodeHostState(oneShot))
  })

  it('hydrates only the history below the window', async () => {
    const { plane, epoch } = await openThread()
    const bodies: RecordEventBody[] = [
      ...transcript(600),
      { type: 'rotated', handoff: 'carry on' },
      ...transcript(20),
    ]
    const { events } = await appendTo({ plane, epoch, bodies })
    await plane.writeCheckpoint(rowAt({ events, atSeq: events.length }))
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    await cache.ready()
    const floor = cache.windowEvents()[0]?.seq ?? 0
    expect(floor).toBe(601)
    const reads = recordReads(plane)

    const full = await cache.fullEvents()

    expect(full.map((event) => event.seq)).toEqual(events.map((event) => event.seq))
    expect(reads.length).toBeGreaterThan(0)
    expect(reads.every((read) => read.afterSeq < floor)).toBe(true)
    expect(reads.every((read) => read.limit <= CLAIM_PAGE_EVENTS)).toBe(true)
  })
})
