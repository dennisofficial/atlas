import { describe, expect, it } from 'bun:test'

import { chainHash } from '../../chain'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../turns'
import { foldHostState, initialHostState } from '../host-state'
import {
  CHECKPOINT_EVERY_BYTES,
  CHECKPOINT_EVERY_EVENTS,
  MIN_CHECKPOINT_EVENTS,
  canUseCheckpoint,
  childSummaryOf,
  olderRowCutoffOf,
  shouldCheckpoint,
  windowFloorOf,
} from '../plan'
import { toCallId } from '../../../events/ids'
import { chainBodies, generateLog } from './log-corpus'

const log = chainBodies(
  Array.from({ length: 12 }, (_, index) => ({
    type: 'user-said' as const,
    text: `m${index}`,
  })),
)

const anchorAt = (seq: number) => ({
  atSeq: seq,
  headHash: seq === 0 ? '0'.repeat(64) : chainHash(log[seq - 1] as never),
})

const head = { seq: 12, hash: chainHash(log[11] as never) }

describe('canUseCheckpoint', () => {
  it('accepts a contiguous suffix that reaches the head', () => {
    expect(canUseCheckpoint({ row: anchorAt(8), head, events: log.slice(8) })).toBe(true)
    expect(canUseCheckpoint({ row: anchorAt(12), head, events: [] })).toBe(true)
  })

  it('refuses a rewind or a summary in the suffix', () => {
    const edited = chainBodies([
      ...log.map((event) => ({ type: 'user-said' as const, text: event.type })),
      { type: 'history-rewound', toSeq: 3 },
    ])
    const editedHead = { seq: 13, hash: chainHash(edited[12] as never) }
    const row = { atSeq: 10, headHash: chainHash(edited[9] as never) }
    expect(canUseCheckpoint({ row, head: editedHead, events: edited.slice(10) })).toBe(false)
  })

  it('refuses a gap in the suffix', () => {
    const gapped = [...log.slice(8, 9), ...log.slice(10)]
    expect(canUseCheckpoint({ row: anchorAt(8), head, events: gapped })).toBe(false)
  })

  it('refuses a row whose hash does not match the chain', () => {
    const row = { atSeq: 8, headHash: 'f'.repeat(64) }
    expect(canUseCheckpoint({ row, head, events: log.slice(8) })).toBe(false)
  })

  it('refuses a suffix that stops before the head or a row past it', () => {
    expect(canUseCheckpoint({ row: anchorAt(8), head, events: log.slice(8, 10) })).toBe(false)
    expect(canUseCheckpoint({ row: anchorAt(12), head: { ...head, seq: 10 }, events: [] })).toBe(
      false,
    )
  })
})

describe('olderRowCutoffOf', () => {
  it('is the lowest sequence an edit in the suffix can reach', () => {
    const edits = chainBodies([
      { type: 'history-rewound', toSeq: 30 },
      {
        type: 'history-summarised',
        fromSeq: 12,
        throughSeq: 20,
        anchor: 'prefix' as never,
        summary: 's',
      },
    ])
    expect(olderRowCutoffOf(edits)).toBe(11)
    expect(olderRowCutoffOf(log)).toBeUndefined()
  })
})

describe('shouldCheckpoint', () => {
  const base = { lastAtSeq: 0, head: { seq: 5000, hash: head.hash }, eventsSince: 0, bytesSince: 0 }

  it('never writes for a small thread', () => {
    expect(
      shouldCheckpoint({ ...base, totalEvents: MIN_CHECKPOINT_EVENTS - 1, eventsSince: 900 }),
    ).toBe(false)
  })

  it('writes at the event or byte threshold', () => {
    const totalEvents = 5000
    expect(
      shouldCheckpoint({ ...base, totalEvents, eventsSince: CHECKPOINT_EVERY_EVENTS - 1 }),
    ).toBe(false)
    expect(shouldCheckpoint({ ...base, totalEvents, eventsSince: CHECKPOINT_EVERY_EVENTS })).toBe(
      true,
    )
    expect(shouldCheckpoint({ ...base, totalEvents, bytesSince: CHECKPOINT_EVERY_BYTES })).toBe(
      true,
    )
  })

  it('does not write twice for the same head', () => {
    expect(
      shouldCheckpoint({ ...base, lastAtSeq: 5000, totalEvents: 5000, eventsSince: 900 }),
    ).toBe(false)
  })
})

describe('windowFloorOf', () => {
  const stateOf = (bodies: Parameters<typeof chainBodies>[0]) =>
    foldHostState({ state: initialHostState, events: chainBodies(bodies) })

  it('reaches the start of a log that was never rotated', () => {
    expect(windowFloorOf(stateOf([{ type: 'user-said', text: 'a' }]))).toBe(1)
  })

  it('stops at the rotation when nothing older is open', () => {
    const filler = Array.from({ length: 10 }, () => ({ type: 'user-said' as const, text: 'a' }))
    const state = stateOf([...filler, { type: 'rotated', handoff: 'h' }, ...filler.slice(0, 3)])
    expect(windowFloorOf(state)).toBe(11)
  })

  it('reaches back to the oldest open call, turn and approval', () => {
    const state = stateOf([
      { type: 'turn-started', turnId: 't0', cause: ETurnCause.Input },
      { type: 'turn-ended', turnId: 't0', outcome: ETurnOutcome.Completed, by: ETurnEndedBy.Agent },
      { type: 'tool-called', callId: toCallId('c1'), name: 'bash', ordinal: 0 },
      { type: 'user-said', text: 'a' },
      { type: 'rotated', handoff: 'h' },
      { type: 'turn-started', turnId: 't1', cause: ETurnCause.Input },
      { type: 'user-said', text: 'b' },
    ])
    expect(windowFloorOf(state)).toBe(3)
  })

  it('never goes below the first event or above the head', () => {
    const state = foldHostState({
      state: initialHostState,
      events: generateLog({ seed: 5, turns: 12, edits: false }),
    })
    expect(windowFloorOf(state)).toBeGreaterThanOrEqual(1)
    expect(windowFloorOf(state)).toBeLessThanOrEqual(state.atSeq + 1)
  })
})

describe('childSummaryOf', () => {
  it('counts pending inputs and reads whether an ending is owed', () => {
    const state = foldHostState({
      state: initialHostState,
      events: chainBodies([
        {
          type: 'input-posted',
          inboxId: 1,
          kind: 'message',
          postedAt: 'a',
          message: { text: 'x' },
        },
        { type: 'user-said', text: 'a' },
        { type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] },
      ]),
    })
    expect(childSummaryOf(state)).toEqual({ pendingInputs: 1, owesEnding: true })
  })
})
