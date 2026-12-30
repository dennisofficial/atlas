import { describe, expect, it } from 'bun:test'

import type { TranscriptRow } from '../transcript-items'
import { ESegmentKind, ETurnKind, turnsOf, type Segment } from '../transcript-turns'
import {
  agentRow,
  browserRow,
  callOf,
  clock,
  thoughtRow,
  toolsRow,
  userRow,
} from './transcript-turn-rows.fixture'

const segmentsOf = (args: {
  items: readonly TranscriptRow[]
  working?: boolean
  turnStartedAt?: string
}): Segment[] => {
  const turn = turnsOf({
    items: [userRow('u1', 0), ...args.items],
    working: args.working ?? false,
    turnStartedAt: args.turnStartedAt,
  }).at(-1)
  if (turn?.kind !== ETurnKind.Agent) throw new Error('expected an agent turn at the tail')
  return turn.segments
}

const openCardsOf = (segments: readonly Segment[]): boolean[] =>
  segments.flatMap((segment) => (segment.kind === ESegmentKind.Browser ? [segment.open] : []))

const ONE_COMMAND = { actions: 'Ran 1 command', failures: 0, live: null }

describe('the segments of a run', () => {
  it('name each work group after what precedes it and time it to what follows', () => {
    const thought = thoughtRow('th1', 1)
    const first = toolsRow('t1', 2)
    const card = browserRow('b1', 10)
    const second = toolsRow('t2', 11)
    const interim = agentRow('a1', 20)
    const third = toolsRow('t3', 21, [callOf({ id: 'c1', failed: true })])

    const segments: unknown = segmentsOf({ items: [thought, first, card, second, interim, third] })

    expect(segments).toStrictEqual([
      {
        kind: 'work',
        id: 'turn:u1:work:start',
        items: [thought, first],
        summary: ONE_COMMAND,
        running: false,
        startedAt: clock(0),
        endedAt: clock(10),
      },
      { kind: 'browser', id: 'turn:u1:browser:b1', item: card, open: false, at: clock(10) },
      {
        kind: 'work',
        id: 'turn:u1:work:turn:u1:browser:b1',
        items: [second],
        summary: ONE_COMMAND,
        running: false,
        startedAt: clock(10),
        endedAt: clock(20),
      },
      { kind: 'message', id: 'a1', item: interim, final: false },
      {
        kind: 'work',
        id: 'turn:u1:work:a1',
        items: [third],
        summary: { ...ONE_COMMAND, failures: 1 },
        running: false,
        startedAt: clock(20),
        endedAt: clock(21),
      },
    ])
  })

  it('leave out every time that is not known', () => {
    const work = toolsRow('t1')
    const card = browserRow('b1')
    const turns = turnsOf({ items: [work, card], working: false })

    expect(turns as unknown).toStrictEqual([
      {
        kind: 'agent',
        id: 'turn:t1',
        segments: [
          {
            kind: 'work',
            id: 'turn:t1:work:start',
            items: [work],
            summary: ONE_COMMAND,
            running: false,
          },
          { kind: 'browser', id: 'turn:t1:browser:b1', item: card, open: false },
        ],
        spawns: [],
        running: false,
      },
    ])
  })

  it('start a work group at its own first row when what precedes it has no time', () => {
    const [, work] = segmentsOf({ items: [agentRow('a1'), toolsRow('t1', 7), toolsRow('t2', 8)] })
    expect(work).toMatchObject({ startedAt: clock(7), endedAt: clock(8) })
  })

  it('mark no message final when a card follows it', () => {
    const [message] = segmentsOf({ items: [agentRow('a1', 1), browserRow('b1', 2)] })
    expect(message).toMatchObject({ kind: ESegmentKind.Message, final: false })
  })
})

describe('the end of a work group', () => {
  it.each([
    ['the row', toolsRow('t1', 9, [callOf({ id: 'c1', at: clock(3), settledAt: clock(4) })])],
    ['the start of a call', toolsRow('t1', 2, [callOf({ id: 'c1', at: clock(9) })])],
    [
      'the end of any call, whatever the order',
      toolsRow('t1', 2, [
        callOf({ id: 'c1', at: clock(3), settledAt: clock(9) }),
        callOf({ id: 'c2', at: clock(4), settledAt: clock(5) }),
      ]),
    ],
    ['a thought', thoughtRow('th1', 9)],
  ])('is the latest time in it: %s', (_name, row) => {
    expect(segmentsOf({ items: [row] })[0]).toMatchObject({ endedAt: clock(9) })
  })

  it('does not move back to an answer stamped before the work settled', () => {
    const work = toolsRow('t1', 2, [callOf({ id: 'c1', settledAt: clock(9) })])
    expect(segmentsOf({ items: [work, agentRow('a1', 5)] })[0]).toMatchObject({ endedAt: clock(9) })
  })
})

describe('a thought in a work summary', () => {
  it.each([
    ['streams', { streaming: true, heldOpen: false }, true],
    ['is held open', { streaming: false, heldOpen: true }, true],
    ['has settled', { streaming: false, heldOpen: false }, false],
  ])('reads as live or not when it %s', (_name, state, live) => {
    const [work] = segmentsOf({ items: [{ ...thoughtRow('th1', 1), ...state }] })
    if (work?.kind !== ESegmentKind.Work) throw new Error('expected a work group')
    expect(work.summary.live !== null).toBe(live)
  })
})

describe('the tail of a running turn', () => {
  it('leaves a message that still streams as the last segment', () => {
    const streaming = { ...agentRow('a1', 5), streaming: true }
    const segments: unknown = segmentsOf({ items: [streaming], working: true })
    expect(segments).toStrictEqual([{ kind: 'message', id: 'a1', item: streaming, final: true }])
  })

  it('leaves an open card as the last segment', () => {
    const card = browserRow('b1', 5)
    const segments: unknown = segmentsOf({ items: [card], working: true })
    expect(segments).toStrictEqual([
      { kind: 'browser', id: 'turn:u1:browser:b1', item: card, open: true, at: clock(5) },
    ])
  })

  it('runs the last work group and leaves the earlier one settled', () => {
    const items = [toolsRow('t1', 1), agentRow('a1', 5), toolsRow('t2', 6)]
    const segments = segmentsOf({ items, working: true })
    expect(segments).toMatchObject([
      { id: 'turn:u1:work:start', running: false },
      { id: 'a1' },
      { id: 'turn:u1:work:a1', running: true, startedAt: clock(5), endedAt: clock(6) },
    ])
    expect(segments).toHaveLength(3)
  })

  it.each([
    ['the turn start when it is later', 30, 30],
    ['its own start when it is later', 2, 5],
  ])('times a running work group from %s', (_name, turnStart, expected) => {
    const items = [agentRow('a1', 5), toolsRow('t1', 6)]
    const work = segmentsOf({ items, working: true, turnStartedAt: clock(turnStart) }).at(-1)
    expect(work).toMatchObject({ running: true, startedAt: clock(expected) })
  })

  it.each([
    ['the message before it', undefined, 5],
    ['the message before it when the turn started earlier', 2, 5],
    ['the turn start when it is later', 30, 30],
  ])('adds an empty work group after a finished message, timed from %s', (_name, turnStart, at) => {
    const message = agentRow('a1', 5)
    const segments: unknown = segmentsOf({
      items: [message],
      working: true,
      ...(turnStart === undefined ? {} : { turnStartedAt: clock(turnStart) }),
    })
    expect(segments).toStrictEqual([
      { kind: 'message', id: 'a1', item: message, final: true },
      {
        kind: 'work',
        id: 'turn:u1:work:a1',
        items: [],
        summary: { actions: '', failures: 0, live: null },
        running: true,
        startedAt: clock(at),
      },
    ])
  })

  it('opens on an empty work group timed from the message that began the turn', () => {
    const segments: unknown = segmentsOf({ items: [], working: true })
    expect(segments).toStrictEqual([
      {
        kind: 'work',
        id: 'turn:u1:work:start',
        items: [],
        summary: { actions: '', failures: 0, live: null },
        running: true,
        startedAt: clock(0),
      },
    ])
  })

  it('leaves out the start of a running work group when no time is known', () => {
    const work = toolsRow('t1')
    const [turn] = turnsOf({ items: [work], working: true })
    expect((turn?.kind === ETurnKind.Agent ? turn.segments : []) as unknown).toStrictEqual([
      {
        kind: 'work',
        id: 'turn:t1:work:start',
        items: [work],
        summary: ONE_COMMAND,
        running: true,
      },
    ])
  })
})

describe('which browser card is open', () => {
  const card = browserRow('b1', 1)

  it.each([
    ['a thought follows it', [card, thoughtRow('th1', 2)], [true]],
    ['a call follows it', [card, toolsRow('t1', 2)], [false]],
    ['a thought and a call follow it', [card, thoughtRow('th1', 2), toolsRow('t1', 3)], [false]],
    ['a message follows it', [card, agentRow('a1', 2)], [false]],
    ['another card follows it', [card, browserRow('b2', 2)], [false, true]],
    ['work came before it', [toolsRow('t1', 0), card], [true]],
  ])('in a running turn, when %s', (_name, items, open) => {
    expect(openCardsOf(segmentsOf({ items, working: true }))).toEqual(open)
  })

  it('is none once the turn has ended', () => {
    expect(openCardsOf(segmentsOf({ items: [card, browserRow('b2', 2)] }))).toEqual([false, false])
  })
})
