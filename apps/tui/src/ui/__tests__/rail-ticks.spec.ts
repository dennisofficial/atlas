import { describe, expect, it } from 'bun:test'

import { railTickColour, railTicksOf } from '../rail-ticks'
import { theme } from '../theme'

const prompt = (key: string, text: string, loaded = true) => ({
  key,
  seq: 1,
  preview: text,
  text,
  loaded,
})

const marks = [prompt('u1', 'first'), prompt('u2', 'second'), prompt('u3', 'third')]

const brightness = (colour: string): number =>
  [1, 3, 5].reduce((sum, at) => sum + parseInt(colour.slice(at, at + 2), 16), 0)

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

  it('lights the message nearest the reader and dims the far ones', () => {
    const ticks = railTicksOf({
      marks,
      offsets: [100, 500, 900],
      total: 1_000,
      scrollTop: 480,
      rows: 100,
    })

    expect(ticks.map((tick) => tick.key)).toEqual(['u1', 'u2', 'u3'])
    expect(ticks[1]?.focus).toBeGreaterThan(ticks[0]?.focus ?? 0)
    expect(ticks[1]?.focus).toBeGreaterThan(ticks[2]?.focus ?? 0)
  })

  it('lights both messages either side of the middle of a long reply', () => {
    const ticks = railTicksOf({
      marks: marks.slice(0, 2),
      offsets: [0, 600],
      total: 1_000,
      scrollTop: 260,
      rows: 30,
    })

    const dim = brightness(railTickColour(0))
    const accent = brightness(railTickColour(1))
    expect(ticks.map((tick) => tick.focus > 0)).toEqual([true, true])
    for (const tick of ticks) {
      const lit = brightness(tick.colour)
      expect(lit).toBeGreaterThan(dim)
      expect(lit).toBeLessThan(accent)
    }
  })

  it('keeps one tick per row and lets the better lit message win the row', () => {
    const ticks = railTicksOf({
      marks,
      offsets: [0, 20, 40],
      total: 10_000,
      scrollTop: 0,
      rows: 4,
    })

    expect(ticks).toHaveLength(1)
    expect(ticks[0]?.key).toBe('u1')
    expect(ticks[0]?.focus).toBeGreaterThan(0.9)
  })

  it('holds a band above the window for the messages it does not hold', () => {
    const ticks = railTicksOf({
      marks: [
        prompt('u1', 'first', false),
        prompt('u2', 'second', false),
        prompt('u3', 'third', false),
        prompt('u4', 'fourth', false),
        prompt('u5', 'fifth'),
      ],
      offsets: [-5, -4, -3, -2, 0],
      total: 1_000,
      scrollTop: 0,
      rows: 30,
    })

    expect(ticks.map((tick) => tick.row)).toEqual([0, 1, 2, 3, 4])
    expect(ticks.map((tick) => tick.key)).toEqual(['u1', 'u2', 'u3', 'u4', 'u5'])
  })

  it('leaves a message the window does not hold unlit', () => {
    const ticks = railTicksOf({
      marks: [prompt('u1', 'first', false), prompt('u2', 'second', false), prompt('u3', 'third')],
      offsets: [-3, -2, 0],
      total: 1_000,
      scrollTop: 0,
      rows: 30,
    })

    expect(ticks.filter((tick) => tick.focus > 0).map((tick) => tick.key)).toEqual(['u3'])
  })

  it('draws nothing into a rail with no rows or no messages', () => {
    expect(railTicksOf({ marks, offsets: [0, 1, 2], total: 3, scrollTop: 0, rows: 0 })).toEqual([])
    expect(railTicksOf({ marks: [], offsets: [], total: 3, scrollTop: 0, rows: 10 })).toEqual([])
  })
})

describe('the colour of a tick', () => {
  it('blends from dim at no focus to the accent at full focus', () => {
    expect(railTickColour(0)).toBe(theme.dim)
    expect(railTickColour(1)).toBe(theme.accent)
  })

  it('lands between the two ends for a message half lit', () => {
    const half = brightness(railTickColour(0.5))

    expect(half).toBeGreaterThan(brightness(theme.dim))
    expect(half).toBeLessThan(brightness(theme.accent))
  })

  it('clamps focus past either end', () => {
    expect(railTickColour(-1)).toBe(theme.dim)
    expect(railTickColour(2)).toBe(theme.accent)
  })
})
