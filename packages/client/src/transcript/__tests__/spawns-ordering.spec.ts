import { describe, expect, it } from 'bun:test'

import { log } from './fixture'
import { spawnItemsOf, withInserted } from '../spawns'

type Timed = { id: string; at?: string | undefined }

const at = (ms: number): string => `2026-10-22T10:00:00.${String(ms).padStart(3, '0')}Z`

const ids = (items: readonly Timed[]): string[] => items.map((item) => item.id)

const counted = (item: Timed) => {
  let reads = 0
  const wrapped = {
    id: item.id,
    get at() {
      reads += 1
      return item.at
    },
  }
  return { wrapped, reads: () => reads }
}

const reference = (args: { items: readonly Timed[]; inserted: readonly Timed[] }): Timed[] => {
  const timeOf = (at: string | undefined): number => {
    const time = at === undefined ? Number.NaN : Date.parse(at)
    return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
  }
  const merged: Timed[] = [...args.items]
  for (const extra of args.inserted) {
    const found = merged.findIndex((item) => timeOf(item.at) > timeOf(extra.at))
    merged.splice(found === -1 ? merged.length : found, 0, extra)
  }
  return merged
}

it('does not index unrelated events to pair sub-agent starts and endings', () => {
  const [message] = log([{ type: 'user-said', text: 'hello' }])
  if (message?.type !== 'user-said') throw new Error('expected a user message')
  let reads = 0
  const event = {
    ...message,
    get id() {
      reads += 1
      return message.id
    },
  }
  expect(spawnItemsOf({ events: [event], lifecycle: [event] })).toEqual([])
  expect(reads).toBe(0)
})

describe('withInserted', () => {
  it('sorts unsorted inserted items by their time', () => {
    const merged = withInserted({
      items: [{ id: 'c', at: at(5) }],
      inserted: [
        { id: 'e', at: at(9) },
        { id: 'a', at: at(1) },
        { id: 'd', at: at(7) },
      ],
    })
    expect(ids(merged)).toEqual(['a', 'c', 'd', 'e'])
  })

  it('keeps ties in input order with ties after the original', () => {
    const merged = withInserted({
      items: [
        { id: 'a', at: at(3) },
        { id: 'b', at: at(3) },
      ],
      inserted: [
        { id: 'x', at: at(3) },
        { id: 'y', at: at(3) },
      ],
    })
    expect(ids(merged)).toEqual(['a', 'b', 'x', 'y'])
  })

  it('keeps missing items in input order after originals', () => {
    const merged = withInserted({
      items: [{ id: 'a', at: at(3) }],
      inserted: [{ id: 'm1' }, { id: 'm2' }],
    })
    expect(ids(merged)).toEqual(['a', 'm1', 'm2'])
  })

  it('treats an invalid timestamp as missing', () => {
    const merged = withInserted({
      items: [{ id: 'a', at: at(3) }],
      inserted: [
        { id: 'bad', at: 'not-a-date' },
        { id: 'b', at: at(1) },
      ],
    })
    expect(ids(merged)).toEqual(['b', 'a', 'bad'])
  })

  it('matches the reference for nonmonotonic originals', () => {
    const items = [
      { id: 'a', at: at(10) },
      { id: 'b', at: at(1) },
      { id: 'c', at: at(7) },
      { id: 'd', at: at(4) },
    ]
    const inserted = [
      { id: 'w', at: at(6) },
      { id: 'x', at: at(0) },
      { id: 'y', at: at(11) },
      { id: 'z', at: at(4) },
    ]
    expect(ids(withInserted({ items, inserted }))).toEqual(ids(reference({ items, inserted })))
  })

  it('returns a copy without reading any timestamp when nothing is inserted', () => {
    const counters = [
      { id: 'a', at: at(2) },
      { id: 'b', at: at(1) },
    ].map(counted)
    const originals = counters.map((entry) => entry.wrapped)
    const merged = withInserted({ items: originals, inserted: [] })
    expect(ids(merged)).toEqual(['a', 'b'])
    expect(merged).not.toBe(originals)
    for (const entry of counters) expect(entry.reads()).toBe(0)
  })

  it('reads each timestamp once regardless of size', () => {
    const items = Array.from({ length: 40 }, (_, index) => ({ id: `i${index}`, at: at(index) }))
    const inserted = Array.from({ length: 40 }, (_, index) => ({
      id: `x${index}`,
      at: at(index + 100),
    }))
    const counters = [...items, ...inserted].map(counted)
    withInserted({
      items: counters.slice(0, items.length).map((entry) => entry.wrapped),
      inserted: counters.slice(items.length).map((entry) => entry.wrapped),
    })
    for (const entry of counters) expect(entry.reads()).toBe(1)
  })
})
