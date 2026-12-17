import { describe, expect, it } from 'bun:test'

import { eventsFromWire } from '@dltech/atlas-client/transcript'
import type { WireEvent } from '@dltech/atlas-wire/web'

import { durableTranscriptOf, ETranscriptKind, transcriptViewOf } from '../transcript-items'
import { ESegmentKind, ETurnKind, turnsOf } from '../transcript-turns'
import { turnFoldOf } from '../turn-fold'

const wire = (seq: number, body: Record<string, unknown>): WireEvent => ({
  id: `evt_${seq}`,
  threadId: 'thr_1',
  seq,
  runId: 'run_1',
  depth: 0,
  at: `2026-10-22T10:00:${String(seq).padStart(2, '0')}.000Z`,
  type: String(body.type),
  body: JSON.stringify(body),
})

const browserCall = (seq: number, callId: string, action: string, tabId = 'tab_1') =>
  wire(seq, {
    type: 'tool-called',
    callId,
    name: 'browser',
    input: { action, tabId },
    ordinal: 0,
  })
const browserResult = (seq: number, callId: string, tabId = 'tab_1') =>
  wire(seq, {
    type: 'tool-result',
    callId,
    name: 'browser',
    ordinal: 0,
    output: { ok: true, message: 'Clicked', tabId, host: 'dashboard.stripe.com' },
  })
const shellCall = (seq: number, callId: string) =>
  wire(seq, { type: 'tool-called', callId, name: 'bash', input: { command: 'ls' }, ordinal: 1 })
const browserFailure = (seq: number, callId: string) =>
  wire(seq, {
    type: 'tool-result',
    callId,
    name: 'browser',
    ordinal: 0,
    output: { ok: false, message: 'No target', tabId: 'tab_1', host: 'dashboard.stripe.com' },
  })
const thought = (seq: number, text: string) =>
  wire(seq, { type: 'assistant-said', parts: [{ type: 'reasoning', text }] })
const replied = (seq: number, text: string) =>
  wire(seq, { type: 'assistant-said', parts: [{ type: 'text', text }] })
const shellResult = (seq: number, callId: string) =>
  wire(seq, { type: 'tool-result', callId, name: 'bash', output: 'a.txt' })

const viewOf = (events: WireEvent[]) => {
  const decoded = eventsFromWire([
    wire(0, { type: 'user-said', text: 'find the invoice' }),
    ...events,
  ])
  return transcriptViewOf({ durable: durableTranscriptOf({ events: decoded }), live: [] })
}

const segmentsOf = (events: WireEvent[], working: boolean) => {
  const view = viewOf(events)
  const turns = turnsOf({ items: view.items, working })
  const turn = turns.findLast((candidate) => candidate.kind === ETurnKind.Agent)
  if (turn?.kind !== ETurnKind.Agent) throw new Error('no agent turn')
  return { view, turn }
}

describe('browser rows', () => {
  it('replaces a browser run with one card and keeps the other calls as tool rows', () => {
    const view = viewOf([
      browserCall(1, 'call_1', 'click'),
      browserResult(2, 'call_1'),
      shellCall(3, 'call_2'),
      shellResult(4, 'call_2'),
    ])

    expect(view.items.map((item) => item.kind)).toEqual([
      ETranscriptKind.User,
      ETranscriptKind.Browser,
      ETranscriptKind.Tools,
    ])
    expect(view.items[1]).toMatchObject({
      group: {
        title: 'dashboard.stripe.com',
        running: false,
        failed: false,
        actions: [{ callId: 'call_1', label: 'Clicked', running: false, failed: false }],
      },
    })
    expect(view.items[2]).toMatchObject({ calls: [{ id: 'call_2' }] })
  })

  it('groups adjacent browser calls on the same tab and splits on unrelated work', () => {
    const view = viewOf([
      browserCall(1, 'call_1', 'click'),
      browserResult(2, 'call_1'),
      browserCall(3, 'call_2', 'type'),
      browserResult(4, 'call_2'),
      shellCall(5, 'call_3'),
      shellResult(6, 'call_3'),
      browserCall(7, 'call_4', 'press'),
      browserResult(8, 'call_4'),
    ])

    const cards = view.items.filter((item) => item.kind === ETranscriptKind.Browser)
    expect(cards).toHaveLength(2)
    expect(cards[0]).toMatchObject({
      group: { actions: [{ callId: 'call_1' }, { callId: 'call_2' }] },
    })
    expect(cards[1]).toMatchObject({ group: { actions: [{ callId: 'call_4' }] } })
  })
})

describe('browser card folding', () => {
  it('keeps the newest card open while the turn shows nothing else', () => {
    const { turn } = segmentsOf(
      [browserCall(1, 'call_1', 'click'), browserResult(2, 'call_1')],
      true,
    )

    expect(turn.segments.map((segment) => segment.kind)).toEqual([ESegmentKind.Browser])
    expect(turn.segments[0]).toMatchObject({ open: true })
  })

  it('collapses on unrelated work but leaves the card in place', () => {
    const { turn } = segmentsOf(
      [
        browserCall(1, 'call_1', 'click'),
        browserResult(2, 'call_1'),
        shellCall(3, 'call_2'),
        shellResult(4, 'call_2'),
      ],
      true,
    )

    expect(turn.segments.map((segment) => segment.kind)).toEqual([
      ESegmentKind.Browser,
      ESegmentKind.Work,
    ])
    expect(turn.segments[0]).toMatchObject({ open: false })
  })

  it('collapses when the turn ends', () => {
    const { turn } = segmentsOf(
      [browserCall(1, 'call_1', 'click'), browserResult(2, 'call_1')],
      false,
    )

    expect(turn.segments[0]).toMatchObject({ open: false })
  })
})

describe('a failed browser card in a folded turn', () => {
  it('stays visible after the turn ends', () => {
    const { turn } = segmentsOf(
      [
        browserCall(1, 'call_1', 'click'),
        browserResult(2, 'call_1'),
        shellCall(3, 'call_2'),
        shellResult(4, 'call_2'),
        browserCall(5, 'call_3', 'click'),
        browserFailure(6, 'call_3'),
        replied(7, 'The invoice is unpaid.'),
      ],
      false,
    )

    const fold = turnFoldOf(turn)
    if (fold === null) throw new Error('expected a fold')
    const shown = fold.shownWhenFolded.filter((segment) => segment.kind === ESegmentKind.Browser)
    expect(shown).toHaveLength(1)
    expect(shown[0]).toMatchObject({ item: { group: { failed: true } } })
  })
})

describe('a browser card across a thinking gap', () => {
  it('keeps one group when the model only reasons between the calls', () => {
    const view = viewOf([
      browserCall(1, 'call_1', 'click'),
      browserResult(2, 'call_1'),
      thought(3, 'the field is there'),
      browserCall(4, 'call_2', 'type'),
      browserResult(5, 'call_2'),
    ])

    const cards = view.items.filter((item) => item.kind === ETranscriptKind.Browser)
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({
      group: { actions: [{ callId: 'call_1' }, { callId: 'call_2' }] },
    })
  })
})

describe('a browser call waiting for the page', () => {
  it('reads as pending rather than done while the executor has not confirmed it', () => {
    const view = viewOf([browserCall(1, 'call_1', 'click')])

    expect(view.items[1]).toMatchObject({
      group: { actions: [{ callId: 'call_1', pending: true, running: false, failed: false }] },
    })
  })
})

describe('a card left behind by a tab change', () => {
  it('leaves only the trailing card open', () => {
    const { turn } = segmentsOf(
      [
        browserCall(1, 'call_1', 'click', 'tab_1'),
        browserResult(2, 'call_1', 'tab_1'),
        browserCall(3, 'call_2', 'click', 'tab_2'),
        browserResult(4, 'call_2', 'tab_2'),
      ],
      true,
    )

    const cards = turn.segments.filter((segment) => segment.kind === ESegmentKind.Browser)
    expect(cards.map((card) => card.open)).toEqual([false, true])
  })
})
