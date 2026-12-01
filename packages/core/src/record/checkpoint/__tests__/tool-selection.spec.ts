import { describe, expect, it } from 'bun:test'

import { TOOL_SEARCH_NAME } from '../../../tools/deferred'
import type { RecordEventBody } from '../../event'
import { toCallId } from '../../../events/ids'
import { decodeHostState, digestOf, encodeHostState } from '../codec'
import { foldHostState, initialHostState, type HostState } from '../host-state'
import { foldKeyOf } from '../key'
import { CORE_SAMPLES } from '../key/core-samples'
import { RECORD_SAMPLES } from '../key/record-samples'
import { chainBodies } from './log-corpus'

const CALL = toCallId('call-1')

const found = (args: {
  discoveredTools?: readonly string[]
  name?: string
  error?: { message: string }
}): RecordEventBody => ({
  type: 'tool-result',
  callId: CALL,
  name: args.name ?? TOOL_SEARCH_NAME,
  output: 'ok',
  modelText: 'ok',
  ...(args.discoveredTools === undefined ? {} : { discoveredTools: args.discoveredTools }),
  ...(args.error === undefined ? {} : { error: args.error }),
})

const stateAfter = (bodies: readonly RecordEventBody[]): HostState =>
  foldHostState({ state: initialHostState, events: chainBodies(bodies) })

const selectedAfter = (bodies: readonly RecordEventBody[]): readonly string[] =>
  stateAfter(bodies).tools.names

describe('the tool selection fold', () => {
  it('adds the tools a search named', () => {
    expect(selectedAfter([found({ discoveredTools: ['mcp__docs__search'] })])).toEqual([
      'mcp__docs__search',
    ])
  })

  it('reports a repeated search once', () => {
    const result = found({ discoveredTools: ['mcp__docs__search'] })
    expect(selectedAfter([result, result])).toEqual(['mcp__docs__search'])
  })

  it('deduplicates within one result and keeps first-discovery order across results', () => {
    expect(
      selectedAfter([
        found({ discoveredTools: ['mcp__docs__fetch', 'mcp__docs__fetch'] }),
        found({ discoveredTools: ['mcp__mail__send', 'mcp__docs__fetch'] }),
      ]),
    ).toEqual(['mcp__docs__fetch', 'mcp__mail__send'])
  })

  it('loads nothing from a search that failed, or from a tool that is not the search', () => {
    expect(
      selectedAfter([
        found({ discoveredTools: ['mcp__docs__search'], error: { message: 'boom' } }),
        found({ discoveredTools: ['mcp__docs__search'], name: 'read' }),
        found({ discoveredTools: [] }),
      ]),
    ).toEqual([])
  })

  it('keeps the selection through a summary that hides the search', () => {
    expect(
      selectedAfter([
        found({ discoveredTools: ['mcp__docs__search'] }),
        { ...RECORD_SAMPLES['history-summarised'], fromSeq: 1, throughSeq: 1 },
        { type: 'user-said', text: 'continue', inboxId: 2 },
      ]),
    ).toEqual(['mcp__docs__search'])
  })

  it('drops a selection whose search was rewound away', () => {
    expect(
      selectedAfter([
        found({ discoveredTools: ['mcp__docs__search'] }),
        { ...RECORD_SAMPLES['history-rewound'], toSeq: 0 },
      ]),
    ).toEqual([])
  })

  it('keeps a search made after the rewind', () => {
    expect(
      selectedAfter([
        found({ discoveredTools: ['mcp__docs__search'] }),
        { ...RECORD_SAMPLES['history-rewound'], toSeq: 0 },
        found({ discoveredTools: ['mcp__mail__send'] }),
      ]),
    ).toEqual(['mcp__mail__send'])
  })

  it('survives the checkpoint codec', () => {
    const state = stateAfter([found({ discoveredTools: ['mcp__docs__search'] })])
    const encoded = encodeHostState(state)
    if ('oversize' in encoded) throw new Error('oversize')
    const version = foldKeyOf({ views: [] })
    const decoded = decodeHostState({
      json: encoded.json,
      digest: digestOf(encoded.json),
      foldVersion: version,
      expected: version,
    })

    expect(decoded?.tools.names).toEqual(['mcp__docs__search'])
  })

  it('round-trips a selection that a summary and a later search extended', () => {
    const state = stateAfter([
      found({ discoveredTools: ['mcp__docs__search'] }),
      { ...RECORD_SAMPLES['history-summarised'], fromSeq: 1, throughSeq: 1 },
      found({ discoveredTools: ['mcp__mail__send'] }),
    ])
    const encoded = encodeHostState(state)
    if ('oversize' in encoded) throw new Error('oversize')
    const version = foldKeyOf({ views: [] })
    const decoded = decodeHostState({
      json: encoded.json,
      digest: digestOf(encoded.json),
      foldVersion: version,
      expected: version,
    })

    expect(decoded?.tools.names).toEqual(['mcp__docs__search', 'mcp__mail__send'])
  })
})

const resumedAt = (bodies: readonly RecordEventBody[], split: number): HostState => {
  const events = chainBodies(bodies)
  const prefix = foldHostState({ state: initialHostState, events: events.slice(0, split) })
  const encoded = encodeHostState(prefix)
  if ('oversize' in encoded) throw new Error('oversize')
  const version = foldKeyOf({ views: [] })
  const decoded = decodeHostState({
    json: encoded.json,
    digest: digestOf(encoded.json),
    foldVersion: version,
    expected: version,
  })
  if (decoded === undefined) throw new Error('decode failed')
  return foldHostState({ state: decoded, events: events.slice(split) })
}

describe('the tool selection across a checkpoint split', () => {
  it('keeps a selection made before the split and adds one made after it', () => {
    const bodies = [
      found({ discoveredTools: ['mcp__docs__search'] }),
      found({ discoveredTools: ['mcp__mail__send'] }),
    ]

    expect(resumedAt(bodies, 1).tools.names).toEqual(['mcp__docs__search', 'mcp__mail__send'])
  })

  it('keeps a selection whose search a later summary hides', () => {
    const bodies = [
      found({ discoveredTools: ['mcp__docs__search'] }),
      { ...RECORD_SAMPLES['history-summarised'], fromSeq: 1, throughSeq: 1 },
      { type: 'user-said', text: 'continue', inboxId: 2 } as RecordEventBody,
    ]
    const full = stateAfter(bodies)

    expect(resumedAt(bodies, 2).tools.names).toEqual(full.tools.names)
    expect(full.tools.names).toEqual(['mcp__docs__search'])
  })

  it('keeps the selection a resumed rewind still keeps', () => {
    const bodies = [
      found({ discoveredTools: ['mcp__docs__search'] }),
      found({ discoveredTools: ['mcp__mail__send'] }),
      { ...RECORD_SAMPLES['history-rewound'], toSeq: 1 },
    ]
    const full = stateAfter(bodies)

    expect(full.tools.names).toEqual(['mcp__docs__search'])
    expect(resumedAt(bodies, 1).tools.names).toEqual(full.tools.names)
  })
})

describe('the tool selection fold beside unrelated results', () => {
  it('ignores a plain tool result', () => {
    expect(selectedAfter([CORE_SAMPLES['tool-result']])).toEqual([])
  })
})
