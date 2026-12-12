import { describe, expect, it } from 'bun:test'

import type { Event } from '@dltech/atlas-core'

import { durableEntries } from '../durable-entries'
import { createTranscriptFold } from '../transcript-fold'
import type { TurnSpend } from '../turn-spend'
import realSlice from './fixtures/real-slice.json' with { type: 'json' }

const real = (): Event[] => realSlice as unknown as Event[]

const at = '2026-01-01T00:00:00.000Z'

const event = (seq: number, body: Record<string, unknown>): Event =>
  ({ id: `e${seq}`, seq, threadId: 't', runId: 'r', depth: 0, at, ...body }) as unknown as Event

const handmade = (): Event[] => [
  event(1, { type: 'context-loaded', slot: 'skill', key: 'tdd', content: 'skill body' }),
  event(2, { type: 'user-said', text: 'do the thing' }),
  event(3, { type: 'assistant-said', parts: [{ type: 'text', text: 'on it' }] }),
  event(4, { type: 'tool-called', callId: 'c1', name: 'bash', input: { command: 'ls' }, at }),
  event(5, {
    type: 'tool-result',
    callId: 'c1',
    name: 'bash',
    output: { command: 'ls', stdout: 'a\nb\nc', exitCode: 0 },
    at,
  }),
  event(6, {
    type: 'history-compacted',
    summary: 'summed up',
    replaced: 3,
    fromSeq: 1,
    throughSeq: 3,
  }),
  event(7, { type: 'tldr-written', anchorSeq: 3, throughSeq: 5, text: 'done', status: 'complete' }),
  event(8, { type: 'assistant-said', parts: [{ type: 'text', text: 'finished' }] }),
]

const turns: TurnSpend[] = [
  {
    runId: 'r' as TurnSpend['runId'],
    threadId: 't' as TurnSpend['threadId'],
    status: 'completed',
    providerId: 'p',
    modelId: 'm',
    steps: 1,
    inputTokens: 1,
    outputTokens: 2,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    startedAt: at,
    endedAt: at,
    durationMs: 9,
  },
]

const foldedTo = (args: { events: Event[]; turns?: TurnSpend[]; splits: number[] }): void => {
  for (const split of args.splits) {
    const fold = createTranscriptFold()
    fold({ events: args.events.slice(0, split), turns: args.turns })
    const incremental = fold({ events: args.events, turns: args.turns })
    const full = durableEntries({ events: args.events, turns: args.turns })
    expect(incremental).toEqual(full)
  }
}

const everySplit = (length: number): number[] =>
  Array.from({ length: length + 1 }, (_value, index) => index)

describe('incremental transcript fold equals a full refold', () => {
  it('matches for every split of the scrubbed real slice', () => {
    const events = real()
    foldedTo({ events, splits: everySplit(events.length) })
  })

  it('matches for every split of a hand-built log with a compaction, a tldr and a turn row', () => {
    const events = handmade()
    foldedTo({ events, turns, splits: everySplit(events.length) })
  })

  it('matches after a prepend (backfill of older events)', () => {
    const events = real()
    const older = handmade().map((item, index) => ({ ...item, seq: index - 8, id: `old${index}` }))
    const fold = createTranscriptFold()
    fold({ events })
    const withPrefix = fold({ events: [...(older as Event[]), ...events] })
    expect(withPrefix).toEqual(durableEntries({ events: [...(older as Event[]), ...events] }))
  })

  it('matches after an edit inside the prefix', () => {
    const events = real()
    const edited = events.map((item, index) =>
      index === Math.floor(events.length / 2)
        ? ({ ...item, text: 'changed by edit' } as Event)
        : item,
    )
    const fold = createTranscriptFold()
    fold({ events })
    expect(fold({ events: edited })).toEqual(durableEntries({ events: edited }))
  })

  it('returns the cached result unchanged when the input identity repeats', () => {
    const events = handmade()
    const fold = createTranscriptFold()
    const first = fold({ events, turns })
    const second = fold({ events, turns })
    expect(second).toBe(first)
  })
})
