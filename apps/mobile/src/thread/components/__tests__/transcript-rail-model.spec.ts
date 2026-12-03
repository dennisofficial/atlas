import { describe, expect, it } from 'bun:test'

import { EMessageAuthor, ERowKind, type MessageRow, type ThreadRow } from '../../row-types'
import {
  marksInViewOf,
  nearestRailIndex,
  previewTopOf,
  RAIL_EDGE_INSET,
  RAIL_FALLBACK_ROW_HEIGHT,
  RAIL_TICK_HEIGHT,
  railMarksOf,
  railTickTopOf,
  railPositionOfY,
  railTicksOf,
} from '../transcript-rail-model'

const you = (id: string, text: string): MessageRow => ({
  kind: ERowKind.Message,
  id,
  author: EMessageAuthor.You,
  at: undefined,
  text,
  streaming: false,
  steer: false,
  attachments: [],
})

const atlas = (id: string, text: string): MessageRow => ({
  ...you(id, text),
  author: EMessageAuthor.Atlas,
})

const heightsOf = (heights: Record<string, number>): Map<string, number> =>
  new Map(Object.entries(heights))

const RAIL_HEIGHT = 500

describe('railMarksOf', () => {
  it('keeps only operator messages, with a one-line preview', () => {
    const marks = railMarksOf([
      you('a', '  first\n   question  '),
      atlas('b', 'not a mark'),
      you('c', '   '),
      you('d', 'second'),
    ])
    expect(marks).toEqual([
      { key: 'a', preview: 'first question' },
      { key: 'd', preview: 'second' },
    ])
  })

  it('has no marks for a transcript of assistant messages', () => {
    expect(railMarksOf([atlas('a', 'hello'), atlas('b', 'again')])).toEqual([])
  })
})

describe('railTicksOf', () => {
  it('places each operator message at its row offset over the content height', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply'), you('c', 'three')]
    const ticks = railTicksOf({
      rows,
      heights: heightsOf({ a: 100, b: 50, c: 100 }),
      total: 500,
    })
    expect(ticks.map((tick) => tick.mark.key)).toEqual(['a', 'c'])
    expect(ticks.map((tick) => tick.offset)).toEqual([0, 150])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.3])
  })

  it('estimates an unmeasured row from the rows that measured', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply'), you('c', 'three')]
    const ticks = railTicksOf({ rows, heights: heightsOf({ b: 50 }), total: 400 })
    expect(ticks.map((tick) => tick.offset)).toEqual([0, 100])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.25])
  })

  it('falls back to a default row height before anything measures', () => {
    const rows: ThreadRow[] = [you('a', 'one'), you('b', 'two')]
    const ticks = railTicksOf({ rows, heights: heightsOf({}), total: RAIL_FALLBACK_ROW_HEIGHT * 4 })
    expect(ticks.map((tick) => tick.offset)).toEqual([0, RAIL_FALLBACK_ROW_HEIGHT])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.25])
  })

  it('reports an offset start when the content height is still unknown', () => {
    const ticks = railTicksOf({
      rows: [you('a', 'one'), you('b', 'two')],
      heights: heightsOf({ a: 40 }),
      total: 0,
    })
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0])
  })
})

describe('railTickTopOf', () => {
  const span = RAIL_HEIGHT - 2 * RAIL_EDGE_INSET - RAIL_TICK_HEIGHT

  it('spreads ticks between the rail insets', () => {
    expect(railTickTopOf({ position: 0, height: RAIL_HEIGHT })).toBe(RAIL_EDGE_INSET)
    expect(railTickTopOf({ position: 1, height: RAIL_HEIGHT })).toBe(RAIL_EDGE_INSET + span)
    expect(railTickTopOf({ position: 0.5, height: RAIL_HEIGHT })).toBe(RAIL_EDGE_INSET + span / 2)
  })

  it('clamps a position outside the rail', () => {
    expect(railTickTopOf({ position: 2, height: RAIL_HEIGHT })).toBe(RAIL_EDGE_INSET + span)
  })
})

describe('railPositionOfY', () => {
  it('inverts the tick placement', () => {
    const top = railTickTopOf({ position: 0.4, height: RAIL_HEIGHT })
    expect(railPositionOfY({ y: top, height: RAIL_HEIGHT })).toBeCloseTo(0.4, 5)
  })

  it('clamps above the first tick and below the last', () => {
    expect(railPositionOfY({ y: 0, height: RAIL_HEIGHT })).toBe(0)
    expect(railPositionOfY({ y: RAIL_HEIGHT, height: RAIL_HEIGHT })).toBe(1)
  })
})

describe('nearestRailIndex', () => {
  const positions = [0, 0.25, 0.5, 0.9]

  it('picks the tick nearest the finger', () => {
    expect(nearestRailIndex({ positions, y: 10, height: RAIL_HEIGHT })).toBe(0)
    const nearHalf = railTickTopOf({ position: 0.52, height: RAIL_HEIGHT })
    expect(nearestRailIndex({ positions, y: nearHalf, height: RAIL_HEIGHT })).toBe(2)
    expect(nearestRailIndex({ positions, y: RAIL_HEIGHT, height: RAIL_HEIGHT })).toBe(3)
  })

  it('has no index when nothing is measured', () => {
    expect(nearestRailIndex({ positions: [], y: 40, height: RAIL_HEIGHT })).toBeUndefined()
  })
})

describe('marksInViewOf', () => {
  it('marks the offsets inside the viewport, edges included', () => {
    expect(
      marksInViewOf({ offsets: [100, 200, 500, 501], viewTop: 100, viewportHeight: 400 }),
    ).toEqual([true, true, true, false])
  })
})

describe('previewTopOf', () => {
  it('centres the card on the finger inside the rail', () => {
    expect(previewTopOf({ y: 250, height: RAIL_HEIGHT, cardHeight: 80 })).toBe(210)
    expect(previewTopOf({ y: 0, height: RAIL_HEIGHT, cardHeight: 80 })).toBe(RAIL_EDGE_INSET)
    expect(previewTopOf({ y: RAIL_HEIGHT, height: RAIL_HEIGHT, cardHeight: 80 })).toBe(
      RAIL_HEIGHT - 80 - RAIL_EDGE_INSET,
    )
  })
})
