import { describe, expect, it } from 'bun:test'
import { decodeHostState, isSeqRef, foldKeyOf, sha256Hex, toCallId } from '@dltech/atlas-core'

import { RecordCache } from '../record-cache'
import { BIG_VALUE, checkpointRowOf, seedWithBigFact } from './spilled-fact-fixtures'
import { THREAD, appendTo, openThread } from './resume-fixtures'

const SMALL = { version: '1:1' }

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
})
