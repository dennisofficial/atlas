import { ECompactionAnchor } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { withSummaryBoundaries } from '../summary-placement'
import { log } from './fixture'

const compacted = (args: {
  fromSeq: number
  throughSeq: number
  summary: string
  auto?: true
}) => ({
  type: 'history-compacted' as const,
  anchor: ECompactionAnchor.Prefix,
  fromSeq: args.fromSeq,
  throughSeq: args.throughSeq,
  summary: args.summary,
  replaced: args.throughSeq - args.fromSeq + 1,
  ...(args.auto === undefined ? {} : { auto: args.auto }),
})

const shape = (events: Parameters<typeof withSummaryBoundaries>[0]): string[] =>
  withSummaryBoundaries(events).events.map((event) => event.id)

describe('marking where the range of a summary ends', () => {
  it('adds a boundary before the first event past the range and keeps the summary where it was written', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] },
      { type: 'user-said', text: 'third' },
      compacted({ fromSeq: 1, throughSeq: 2, summary: 'two rows' }),
    ])

    expect(shape(events)).toEqual(['event-1', 'event-2', 'event-4:cut', 'event-3', 'event-4'])
    expect([...withSummaryBoundaries(events).moved].map(String)).toEqual(['event-4'])
  })

  it('adds nothing for a summary already at the end of its range', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] },
      compacted({ fromSeq: 1, throughSeq: 2, summary: 'two rows' }),
      { type: 'user-said', text: 'fourth' },
    ])

    expect(withSummaryBoundaries(events).events).toEqual(events)
    expect(withSummaryBoundaries(events).moved.size).toBe(0)
  })

  it('marks two summaries each at their own cut, in their original order', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] },
      { type: 'user-said', text: 'third' },
      compacted({ fromSeq: 1, throughSeq: 1, summary: 'the first row' }),
      compacted({ fromSeq: 2, throughSeq: 2, summary: 'the second row' }),
    ])

    expect(shape(events)).toEqual([
      'event-1',
      'event-4:cut',
      'event-2',
      'event-5:cut',
      'event-3',
      'event-4',
      'event-5',
    ])
  })

  it('keeps an event inside the range above the boundary', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'context-loaded', slot: 'skills', key: 'skills', content: 'a skill' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] },
      { type: 'user-said', text: 'fourth' },
      compacted({ fromSeq: 1, throughSeq: 2, summary: 'two rows' }),
    ])

    expect(shape(events)).toEqual([
      'event-1',
      'event-2',
      'event-5:cut',
      'event-3',
      'event-4',
      'event-5',
    ])
  })

  it('returns the same events when there is no summary', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] },
    ])

    expect(withSummaryBoundaries(events).events).toEqual(events)
  })
})

describe('marking where the range of an automatic summary ends', () => {
  it('sits above work the agent still reads word for word', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'two' }] },
      compacted({ fromSeq: 1, throughSeq: 2, summary: 'two rows', auto: true }),
      { type: 'assistant-said', parts: [{ type: 'text', text: 'three' }] },
    ])

    expect(shape(events)).toEqual([
      'event-1',
      'event-2',
      'event-4:cut',
      'event-3',
      'event-4',
      'event-5',
    ])
  })

  it('sits at its own cut when a later manual summary covers more', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'user-said', text: 'second' },
      compacted({ fromSeq: 1, throughSeq: 1, summary: 'automatic', auto: true }),
      { type: 'user-said', text: 'fourth' },
      compacted({ fromSeq: 1, throughSeq: 3, summary: 'manual' }),
    ])

    expect(shape(events)).toEqual([
      'event-1',
      'event-3:cut',
      'event-2',
      'event-3',
      'event-5:cut',
      'event-4',
      'event-5',
    ])
  })
})

describe('the time and order a boundary carries', () => {
  it('takes the time of the row it follows, while the summary keeps its own', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'user-said', text: 'second' },
      compacted({ fromSeq: 1, throughSeq: 1, summary: 'one row' }),
    ]).map((event, index) => ({ ...event, at: `2026-01-01T00:00:0${index}.000Z` }))

    const placed = withSummaryBoundaries(events).events

    expect(placed.map((event) => [event.id as string, event.at.slice(17, 19)])).toEqual([
      ['event-1', '00'],
      ['event-3:cut', '00'],
      ['event-2', '01'],
      ['event-3', '02'],
    ])
  })

  it('has a sequence of its own, between the rows around it', () => {
    const events = log([
      { type: 'user-said', text: 'first' },
      { type: 'user-said', text: 'second' },
      compacted({ fromSeq: 1, throughSeq: 1, summary: 'one row' }),
    ])

    expect(withSummaryBoundaries(events).events.map((event) => event.seq)).toEqual([1, 1.5, 2, 3])
  })
})
