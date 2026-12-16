import { describe, expect, it } from 'bun:test'
import { MAX_READ_LIMIT, type ControlPlane } from '@dltech/atlas-control'
import {
  decodeHostState,
  isSeqRef,
  foldKeyOf,
  sha256Hex,
  toCallId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { RecordCache } from '../record-cache'
import { BIG_VALUE, checkpointRowOf, factOf, seedWithBigFact } from './spilled-fact-fixtures'
import { THREAD, appendTo, openThread, said, type ReadParams } from './resume-fixtures'

const SMALL = { version: '1:1' }

const bigValueOf = (index: number) => ({ ...BIG_VALUE, index })

const seedSparseFacts = async (args: {
  facts: number
  gap: number
}): Promise<{ plane: ControlPlane; factSeqs: number[] }> => {
  const { plane, epoch } = await openThread()
  const bodies: RecordEventBody[] = []
  for (let index = 0; index < args.facts; index += 1) {
    for (let at = 0; at < args.gap; at += 1) bodies.push(said(`line ${index}-${at}`))
    bodies.push(
      factOf({ key: `cloud-sync:sparse-${index}`, kind: 'cloud-sync', value: bigValueOf(index) }),
    )
    bodies.push(factOf({ key: `cloud-sync:inline-${index}`, kind: 'cloud-sync', value: SMALL }))
  }
  const { events } = await appendTo({ plane, epoch, bodies })
  await plane.writeCheckpoint(checkpointRowOf({ events, atSeq: events.length }))
  const factSeqs = events
    .filter((event) => event.type === 'fact-recorded' && event.key.startsWith('cloud-sync:sparse-'))
    .map((event) => event.seq)
  return { plane, factSeqs }
}

const factReadsOf = (plane: ControlPlane): ReadParams[] => {
  const reads: ReadParams[] = []
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    if (params.onlyTypes !== undefined) reads.push(params)
    return readEvents(params)
  }
  return reads
}

const seeded = async () => {
  const { plane, epoch } = await openThread()
  await seedWithBigFact({
    plane,
    epoch,
    facts: [
      { key: 'cloud-sync:files', kind: 'cloud-sync', value: BIG_VALUE },
      { key: 'cloud-sync:signing', kind: 'cloud-sync', value: SMALL },
    ],
  })
  return plane
}

describe('RecordCache claimed from a checkpoint with spilled fact values', () => {
  it('stores a reference in the checkpoint row for a fact over the inline limit', async () => {
    const plane = await seeded()
    const { rows } = await plane.readCheckpoints({
      threadId: THREAD,
      foldVersion: foldKeyOf({ views: [] }),
    })
    const row = rows[0]
    const full =
      row === undefined
        ? undefined
        : await plane.readCheckpoint({
            threadId: THREAD,
            foldVersion: row.foldVersion,
            atSeq: row.atSeq,
          })
    const decoded = decodeHostState({
      json: full?.state ?? '',
      digest: row?.digest ?? '',
      foldVersion: row?.foldVersion ?? '',
      expected: foldKeyOf({ views: [] }),
      sha256: sha256Hex,
    })
    expect(decoded?.book.facts.map((fact) => isSeqRef(fact.value))).toEqual([true, false])
  })

  it('returns the real value from factsWithPrefix and fact', async () => {
    const plane = await seeded()
    const cache = await RecordCache.load({ plane, threadId: THREAD })

    expect(cache.loadedFromFold()).toBe(false)
    const book = cache.bookkeeping()
    expect(book.factsWithPrefix('cloud-sync:').map((fact) => fact.value)).toEqual([
      BIG_VALUE,
      SMALL,
    ])
    expect(book.fact('cloud-sync:files')).toEqual({ found: true, value: BIG_VALUE })
  })

  it('reaches the same book as a full fold', async () => {
    const plane = await seeded()
    const claimed = await RecordCache.load({ plane, threadId: THREAD })
    const folded = await RecordCache.load({ plane, threadId: THREAD, windowed: false })

    expect(claimed.hostState().book).toEqual(folded.hostState().book)
  })

  it('folds in full when a referenced event cannot be read', async () => {
    const plane = await seeded()
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = async (params) =>
      params.onlyTypes === undefined ? readEvents(params) : { events: [] }

    const cache = await RecordCache.load({ plane, threadId: THREAD })

    expect(cache.loadedFromFold()).toBe(true)
    expect(cache.bookkeeping().fact('cloud-sync:files')).toEqual({ found: true, value: BIG_VALUE })
  })

  it('reads the referenced events in one page when the facts are close together', async () => {
    const plane = await seeded()
    const readEvents = plane.readEvents.bind(plane)
    const onlyTypes: unknown[] = []
    plane.readEvents = (params) => {
      if (params.onlyTypes !== undefined) onlyTypes.push(params.onlyTypes)
      return readEvents(params)
    }

    await RecordCache.load({ plane, threadId: THREAD })

    expect(onlyTypes).toEqual([['fact-recorded']])
  })

  it('resolves spilled pending input text, tool call input and assistant text', async () => {
    const { plane, epoch } = await openThread()
    const big = 'x'.repeat(9000)
    const { events } = await appendTo({
      plane,
      epoch,
      bodies: [
        {
          type: 'input-posted',
          inboxId: 1,
          kind: 'message',
          postedAt: 'a',
          message: { text: big },
        },
        { type: 'tool-called', callId: toCallId('c1'), name: 'bash', input: { big }, ordinal: 0 },
        { type: 'assistant-said', parts: [{ type: 'text', text: big }] },
      ],
    })
    await plane.writeCheckpoint(checkpointRowOf({ events, atSeq: events.length }))

    const cache = await RecordCache.load({ plane, threadId: THREAD })

    const state = cache.hostState()
    expect(cache.loadedFromFold()).toBe(false)
    expect(state.loop.state.pending[0]?.input).toEqual({ big })
    expect(state.loop.assistantRef).toBeUndefined()
    expect(state.loop.state.lastAssistant?.parts).toEqual([{ type: 'text', text: big }])
    expect(state.pending.pending[0]?.textRef).toBeUndefined()
    expect(state.pending.pending[0]?.message?.text).toBe(big)
  })

  it('reads only the referenced fact events when they are spread across the log', async () => {
    const { plane, factSeqs } = await seedSparseFacts({ facts: 30, gap: 20 })
    const reads = factReadsOf(plane)

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(cache.loadedFromFold()).toBe(false)
    expect(reads).toHaveLength(1)
    expect(reads[0]?.onlySeqs).toEqual(factSeqs)
    expect(report.events).toBe(factSeqs.length)
    expect(report.pages).toBe(1)
  })

  it('reaches the same book as a full fold with spread out references', async () => {
    const { plane } = await seedSparseFacts({ facts: 6, gap: 9 })
    const claimed = await RecordCache.load({ plane, threadId: THREAD })
    const folded = await RecordCache.load({ plane, threadId: THREAD, windowed: false })

    expect(claimed.loadedFromFold()).toBe(false)
    expect(claimed.hostState().book).toEqual(folded.hostState().book)
  })

  it('batches more references than one read allows, without a trailing page', async () => {
    const { plane, factSeqs } = await seedSparseFacts({ facts: MAX_READ_LIMIT + 1, gap: 0 })
    const reads = factReadsOf(plane)

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(cache.loadedFromFold()).toBe(false)
    expect(factSeqs.length).toBe(MAX_READ_LIMIT + 1)
    expect(reads.map((read) => read.onlySeqs?.length)).toEqual([MAX_READ_LIMIT, 1])
    expect(report.events).toBe(factSeqs.length)
    const book = cache.bookkeeping()
    expect(book.fact('cloud-sync:sparse-0')).toEqual({ found: true, value: bigValueOf(0) })
    expect(book.fact(`cloud-sync:sparse-${factSeqs.length - 1}`)).toEqual({
      found: true,
      value: bigValueOf(factSeqs.length - 1),
    })
  })
})
