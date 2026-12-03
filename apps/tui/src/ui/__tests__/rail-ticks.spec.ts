import { describe, expect, it } from 'bun:test'

import { railTicksOf } from '../rail-ticks'

const marks = [
  { key: 'u1', preview: 'first' },
  { key: 'u2', preview: 'second' },
  { key: 'u3', preview: 'third' },
]

describe('the ticks on the rail', () => {
  it('places each message at its share of the content height', () => {
    const ticks = railTicksOf({
      marks,
      offsets: [0, 500, 1_000],
      total: 1_000,
      scrollTop: 900,
      rows: 11,
    })

    expect(ticks.map((tick) => tick.row)).toEqual([0, 5, 10])
    expect(ticks.map((tick) => tick.key)).toEqual(['u1', 'u2', 'u3'])
  })

  it('brightens only the messages whose block is on screen', () => {
    const ticks = railTicksOf({
      marks,
      offsets: [100, 500, 900],
      total: 1_000,
      scrollTop: 480,
      rows: 100,
    })

    expect(ticks.filter((tick) => tick.inView).map((tick) => tick.key)).toEqual(['u2'])
  })

  it('keeps one tick per row and lets the message in view win the row', () => {
    const ticks = railTicksOf({
      marks,
      offsets: [0, 20, 40],
      total: 10_000,
      scrollTop: 0,
      rows: 4,
    })

    expect(ticks).toHaveLength(1)
    expect(ticks[0]?.key).toBe('u1')
    expect(ticks[0]?.inView).toBe(true)
  })

  it('draws nothing into a rail with no rows or no messages', () => {
    expect(railTicksOf({ marks, offsets: [0, 1, 2], total: 3, scrollTop: 0, rows: 0 })).toEqual([])
    expect(railTicksOf({ marks: [], offsets: [], total: 3, scrollTop: 0, rows: 10 })).toEqual([])
  })
})
