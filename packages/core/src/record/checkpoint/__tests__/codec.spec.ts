import { describe, expect, it } from 'bun:test'

import { toCallId } from '../../../events/ids'
import { decodeHostState, digestOf, encodeHostState, encodeHostStateWith } from '../codec'
import { foldHostState, initialHostState } from '../host-state'
import { foldKeyOf } from '../key'
import { isSeqRef } from '../types'
import { chainBodies, generateLog } from './log-corpus'

const VERSION = foldKeyOf({ views: [] })

const encodedOf = (events = generateLog({ seed: 3, turns: 10, edits: true })) =>
  encodeHostState(foldHostState({ state: initialHostState, events }))

const decodeWith = (args: { json: string; digest: string; foldVersion?: string }) =>
  decodeHostState({
    json: args.json,
    digest: args.digest,
    foldVersion: args.foldVersion ?? VERSION,
    expected: VERSION,
  })

describe('the host state codec', () => {
  it('round trips a folded log, Maps and Sets included', () => {
    const state = foldHostState({
      state: initialHostState,
      events: generateLog({ seed: 3, turns: 10, edits: true }),
    })
    const encoded = encodedOf()
    const decoded = decodeWith(encoded)
    expect(decoded).toEqual(state)
    expect(decoded?.loop.state.dispatched).toBeInstanceOf(Set)
    expect(decoded?.book.firstFacts).toBeInstanceOf(Map)
  })

  it('round trips the pieces an automatic summary leaves around an earlier marker', () => {
    const state = {
      ...initialHostState,
      visibility: {
        spans: [
          {
            createdAt: 9,
            fromSeq: 1,
            throughSeq: 4,
            keepSurvivors: true,
            keepTurns: false,
          },
          {
            createdAt: 12,
            fromSeq: 1,
            throughSeq: 8,
            keepSurvivors: true,
            keepTurns: false,
          },
          {
            createdAt: 12,
            fromSeq: 10,
            throughSeq: 11,
            keepSurvivors: true,
            keepTurns: false,
          },
        ],
      },
    }

    const decoded = decodeWith(encodeHostState(state))

    expect(decoded?.visibility.spans).toEqual(state.visibility.spans)
  })

  it('refuses a body that does not match its digest', () => {
    const encoded = encodedOf()
    expect(decodeWith({ json: `${encoded.json} `, digest: encoded.digest })).toBeUndefined()
  })

  it('refuses a row of another fold version', () => {
    const encoded = encodedOf()
    expect(decodeWith({ ...encoded, foldVersion: '99' })).toBeUndefined()
  })

  it('refuses a body of the wrong shape even with a matching digest', () => {
    const json = JSON.stringify({ version: 1, loop: 3 })
    expect(decodeWith({ json, digest: digestOf(json) })).toBeUndefined()
    const notJson = 'not json'
    expect(decodeWith({ json: notJson, digest: digestOf(notJson) })).toBeUndefined()
  })

  it('round trips a state of more than a megabyte in full', () => {
    const facts = Array.from({ length: 12_000 }, (_, index) => ({
      key: `fact-with-a-long-key-${index}`,
      kind: 'note',
      seq: index + 1,
      value: { n: index },
    }))
    const state = {
      ...initialHostState,
      atSeq: facts.length,
      eventsFolded: facts.length,
      book: {
        ...initialHostState.book,
        facts,
        firstFacts: new Map(facts.map(({ key, ...first }) => [key, first] as const)),
      },
    }
    const encoded = encodeHostState(state)
    expect(encoded.bytes).toBeGreaterThan(1024 * 1024)
    expect(encoded.digest).toBe(digestOf(encoded.json))
    const decoded = decodeWith(encoded)
    expect(decoded).toEqual(state)
    expect(decoded?.book.facts).toHaveLength(12_000)
    expect(decoded?.book.firstFacts.size).toBe(12_000)
  })

  it('stores a value above its limit as a sequence reference', () => {
    const big = 'x'.repeat(9000)
    const events = chainBodies([
      { type: 'input-posted', inboxId: 1, kind: 'message', postedAt: 'a', message: { text: big } },
      { type: 'tool-called', callId: toCallId('c1'), name: 'bash', input: { big }, ordinal: 0 },
      { type: 'assistant-said', parts: [{ type: 'text', text: big }] },
      { type: 'fact-recorded', key: 'k', kind: 'note', value: { big: 'y'.repeat(600) } },
    ])
    const decoded = decodeWith(encodedOf(events))
    expect(decoded?.loop.state.pending[0]?.input).toEqual({ ref: 2 })
    expect(decoded?.loop.assistantRef).toBe(3)
    expect(decoded?.loop.state.lastAssistant?.parts).toEqual([])
    expect(decoded?.pending.pending[0]?.textRef).toBe(1)
    expect(decoded?.pending.pending[0]?.message?.text).toBe('')
    expect(isSeqRef(decoded?.book.facts[0]?.value)).toBe(true)
    expect(decoded?.book.facts[0]?.value).toEqual({ ref: 4 })
  })

  it('keeps a value that looks like a reference apart from a real one', () => {
    const events = chainBodies([
      { type: 'fact-recorded', key: 'k', kind: 'note', value: { $map: [[1, 2]], ref: 1 } },
    ])
    const decoded = decodeWith(encodedOf(events))
    expect(decoded?.book.facts[0]?.value).toEqual({ $map: [[1, 2]], ref: 1 })
  })
})

describe('the host state codec with an injected digest', () => {
  const upper = (bytes: Uint8Array): string => `x${bytes.byteLength}`

  it('writes and checks the digest with the function it is given', () => {
    const state = foldHostState({
      state: initialHostState,
      events: generateLog({ seed: 3, turns: 10, edits: true }),
    })
    const encoded = encodeHostStateWith({ state, sha256: upper })

    expect(encoded.digest).toBe(`x${encoded.bytes}`)
    expect(
      decodeHostState({ ...encoded, foldVersion: VERSION, expected: VERSION, sha256: upper }),
    ).toEqual(state)
    expect(decodeWith(encoded)).toBeUndefined()
  })

  it('keeps the portable digest as the default', () => {
    const encoded = encodedOf()
    expect(encoded.digest).toBe(digestOf(encoded.json))
  })
})
