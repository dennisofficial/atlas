import { describe, expect, it } from 'bun:test'

import type { RailPromptMark } from '@dltech/atlas-client/stream'

import { EMessageAuthor, ERowKind, type MessageRow, type ThreadRow } from '../../row-types'
import {
  nearestRailIndex,
  previewTopOf,
  RAIL_EDGE_INSET,
  RAIL_FALLBACK_ROW_HEIGHT,
  RAIL_SCROLL_RETRY_LIMIT,
  RAIL_TICK_HEIGHT,
  railAnchorOf,
  railBandOf,
  railFocusOf,
  railMarksOf,
  railRowMarksOf,
  railPreviewSizeOf,
  railScrollOffsetOf,
  railScrollRetryOf,
  railSpansOf,
  railTickTopOf,
  railPositionOfY,
  railTicksOf,
  railViewPositionOf,
  railWindowTopOf,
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

const markOf = (key: string, seq: number, loaded: boolean): RailPromptMark => ({
  key,
  seq,
  preview: key,
  text: key,
  loaded,
})

const ticksOf = (args: {
  rows: readonly ThreadRow[]
  heights: ReadonlyMap<string, number>
  total?: number
  marks?: readonly RailPromptMark[]
}) => {
  const spans = railSpansOf({ rows: args.rows, heights: args.heights })
  return railTicksOf({
    marks: args.marks ?? railRowMarksOf(args.rows),
    rows: args.rows,
    spans: args.total === undefined ? spans : { ...spans, total: args.total },
  })
}

const RAIL_HEIGHT = 500
const FULL_BAND = railBandOf({ height: RAIL_HEIGHT, topInset: 0, bottomInset: 0 })

describe('railMarksOf', () => {
  it('carries the marks the stream holds, loaded or not', () => {
    const marks = railMarksOf({
      prompts: [{ key: 'p1', seq: 4, preview: 'first', text: 'first' }],
      events: [],
      rows: [you('a', 'from a row')],
    })
    expect(marks).toEqual([{ key: 'p1', seq: 4, preview: 'first', text: 'first', loaded: false }])
  })

  it('falls back to the loaded rows while the stream holds no marks', () => {
    const marks = railMarksOf({
      prompts: [],
      events: [],
      rows: [you('a', 'from a row'), atlas('b', 'reply')],
    })
    expect(marks).toEqual([
      { key: 'a', seq: 0, preview: 'from a row', text: 'from a row', loaded: true },
    ])
  })
})

describe('railRowMarksOf', () => {
  it('keeps only operator messages, with a one-line preview', () => {
    const marks = railRowMarksOf([
      you('a', '  first\n   question  '),
      atlas('b', 'not a mark'),
      you('c', '   '),
      you('d', 'second'),
    ])
    expect(marks).toEqual([
      { key: 'a', seq: 0, preview: 'first question', text: 'first\n   question', loaded: true },
      { key: 'd', seq: 0, preview: 'second', text: 'second', loaded: true },
    ])
  })

  it('has no marks for a transcript of assistant messages', () => {
    expect(railRowMarksOf([atlas('a', 'hello'), atlas('b', 'again')])).toEqual([])
  })
})

describe('railSpansOf', () => {
  it('stacks measured rows and estimates the rest from them', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply'), you('c', 'three')]
    expect(railSpansOf({ rows, heights: heightsOf({ b: 50 }) })).toEqual({
      offsets: [0, 50, 100],
      total: 150,
    })
  })

  it('uses the default height before any row measures', () => {
    const rows: ThreadRow[] = [you('a', 'one'), you('b', 'two'), you('c', 'three')]
    expect(railSpansOf({ rows, heights: heightsOf({}) })).toEqual({
      offsets: [0, RAIL_FALLBACK_ROW_HEIGHT, RAIL_FALLBACK_ROW_HEIGHT * 2],
      total: RAIL_FALLBACK_ROW_HEIGHT * 3,
    })
  })
})

describe('railTicksOf', () => {
  it('places each operator message at its row offset over the content height', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply'), you('c', 'three')]
    const ticks = ticksOf({ rows, heights: heightsOf({ a: 100, b: 50, c: 100 }), total: 500 })
    expect(ticks.map((tick) => tick.mark.key)).toEqual(['a', 'c'])
    expect(ticks.map((tick) => tick.offset)).toEqual([0, 150])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.3])
  })

  it('estimates an unmeasured row from the rows that measured', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply'), you('c', 'three')]
    const ticks = ticksOf({ rows, heights: heightsOf({ b: 50 }), total: 400 })
    expect(ticks.map((tick) => tick.offset)).toEqual([0, 100])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.25])
  })

  it('falls back to a default row height before anything measures', () => {
    const rows: ThreadRow[] = [you('a', 'one'), you('b', 'two')]
    const ticks = ticksOf({
      rows,
      heights: heightsOf({}),
      total: RAIL_FALLBACK_ROW_HEIGHT * 4,
    })
    expect(ticks.map((tick) => tick.offset)).toEqual([0, RAIL_FALLBACK_ROW_HEIGHT])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.25])
  })

  it('spreads every row of the transcript, not only the rows that measured', () => {
    const rows: ThreadRow[] = [
      you('a', 'one'),
      atlas('b', 'reply'),
      atlas('c', 'reply'),
      you('d', 'four'),
    ]
    const ticks = ticksOf({ rows, heights: heightsOf({ d: 30 }) })
    expect(ticks.map((tick) => tick.mark.key)).toEqual(['a', 'd'])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.75])
  })

  it('reports an offset start when the content height is still unknown', () => {
    const rows: ThreadRow[] = [you('a', 'one'), you('b', 'two')]
    const ticks = ticksOf({ rows, heights: heightsOf({ a: 40 }), total: 0 })
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0])
  })

  it('places unloaded marks above the loaded rows, a loaded mark gap apart', () => {
    const rows: ThreadRow[] = [
      you('c', 'one'),
      atlas('x', 'reply'),
      you('e', 'three'),
      atlas('y', 'reply'),
    ]
    const ticks = ticksOf({
      rows,
      heights: heightsOf({ c: 100, x: 100, e: 100, y: 100 }),
      marks: [
        markOf('a', 1, false),
        markOf('b', 2, false),
        markOf('c', 3, true),
        markOf('e', 4, true),
      ],
    })
    expect(ticks.map((tick) => tick.mark.key)).toEqual(['a', 'b', 'c', 'e'])
    expect(ticks.map((tick) => tick.offset)).toEqual([-400, -200, 0, 200])
    expect(ticks.map((tick) => tick.position)).toEqual([0, 0.25, 0.5, 0.75])
  })

  it('spaces unloaded marks by the row height before any mark is loaded', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply')]
    const ticks = ticksOf({
      rows,
      heights: heightsOf({ a: 100, b: 100 }),
      marks: [markOf('p', 1, false), markOf('q', 2, false)],
    })
    expect(ticks.map((tick) => tick.offset)).toEqual([
      -2 * RAIL_FALLBACK_ROW_HEIGHT,
      -RAIL_FALLBACK_ROW_HEIGHT,
    ])
    expect(ticks.map((tick) => tick.position)).toEqual([0, RAIL_FALLBACK_ROW_HEIGHT / 344])
  })
})

describe('railWindowTopOf', () => {
  it('returns the offset where the loaded window starts', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply'), you('c', 'three')]
    const spans = railSpansOf({ rows, heights: heightsOf({ a: 100, b: 50, c: 100 }) })
    expect(railWindowTopOf({ rows, spans, rowId: 'c' })).toBe(150)
  })

  it('is zero for the first row, a missing row or no window at all', () => {
    const rows: ThreadRow[] = [you('a', 'one'), atlas('b', 'reply')]
    const spans = railSpansOf({ rows, heights: heightsOf({ a: 100 }) })
    expect(railWindowTopOf({ rows, spans, rowId: 'a' })).toBe(0)
    expect(railWindowTopOf({ rows, spans, rowId: 'gone' })).toBe(0)
    expect(railWindowTopOf({ rows, spans, rowId: undefined })).toBe(0)
  })
})

describe('railBandOf', () => {
  it('spans from below the header to above the composer', () => {
    expect(railBandOf({ height: 800, topInset: 96, bottomInset: 210 })).toEqual({
      top: 96,
      bottom: 590,
    })
  })

  it('collapses to the header when the insets leave no room', () => {
    expect(railBandOf({ height: 300, topInset: 200, bottomInset: 400 })).toEqual({
      top: 200,
      bottom: 200,
    })
  })

  it('takes the whole layer when neither inset applies', () => {
    expect(railBandOf({ height: 640, topInset: 0, bottomInset: 0 })).toEqual({
      top: 0,
      bottom: 640,
    })
  })
})

describe('railTickTopOf', () => {
  const span = RAIL_HEIGHT - 2 * RAIL_EDGE_INSET - RAIL_TICK_HEIGHT

  it('spreads ticks between the rail insets', () => {
    expect(railTickTopOf({ position: 0, band: FULL_BAND })).toBe(RAIL_EDGE_INSET)
    expect(railTickTopOf({ position: 1, band: FULL_BAND })).toBe(RAIL_EDGE_INSET + span)
    expect(railTickTopOf({ position: 0.5, band: FULL_BAND })).toBe(RAIL_EDGE_INSET + span / 2)
  })

  it('clamps a position outside the rail', () => {
    expect(railTickTopOf({ position: 2, band: FULL_BAND })).toBe(RAIL_EDGE_INSET + span)
  })

  it('keeps every tick between the header and the composer', () => {
    const band = railBandOf({ height: RAIL_HEIGHT, topInset: 120, bottomInset: 180 })
    const insetSpan = RAIL_HEIGHT - 120 - 180 - 2 * RAIL_EDGE_INSET - RAIL_TICK_HEIGHT
    expect(railTickTopOf({ position: 0, band })).toBe(120 + RAIL_EDGE_INSET)
    expect(railTickTopOf({ position: 1, band })).toBe(120 + RAIL_EDGE_INSET + insetSpan)
  })
})

describe('railPositionOfY', () => {
  it('inverts the tick placement', () => {
    const top = railTickTopOf({ position: 0.4, band: FULL_BAND })
    expect(railPositionOfY({ y: top, band: FULL_BAND })).toBeCloseTo(0.4, 5)
  })

  it('clamps above the first tick and below the last', () => {
    expect(railPositionOfY({ y: 0, band: FULL_BAND })).toBe(0)
    expect(railPositionOfY({ y: RAIL_HEIGHT, band: FULL_BAND })).toBe(1)
  })

  it('maps a finger in an inset band to the nearest end', () => {
    const band = railBandOf({ height: RAIL_HEIGHT, topInset: 120, bottomInset: 180 })
    expect(railPositionOfY({ y: 60, band })).toBe(0)
    expect(railPositionOfY({ y: 400, band })).toBe(1)
  })
})

describe('nearestRailIndex', () => {
  const positions = [0, 0.25, 0.5, 0.9]

  it('picks the tick nearest the finger', () => {
    expect(nearestRailIndex({ positions, y: 10, band: FULL_BAND })).toBe(0)
    const nearHalf = railTickTopOf({ position: 0.52, band: FULL_BAND })
    expect(nearestRailIndex({ positions, y: nearHalf, band: FULL_BAND })).toBe(2)
    expect(nearestRailIndex({ positions, y: RAIL_HEIGHT, band: FULL_BAND })).toBe(3)
  })

  it('picks the last mark for a finger under the composer', () => {
    const band = railBandOf({ height: RAIL_HEIGHT, topInset: 96, bottomInset: 200 })
    expect(nearestRailIndex({ positions, y: 460, band })).toBe(3)
  })

  it('has no index when nothing is measured', () => {
    expect(nearestRailIndex({ positions: [], y: 40, band: FULL_BAND })).toBeUndefined()
  })
})

describe('railAnchorOf', () => {
  it('sits at the middle of the viewport', () => {
    expect(railAnchorOf({ viewTop: 300, viewportHeight: 900 })).toBe(750)
  })

  it('rests at the content top before the viewport measures', () => {
    expect(railAnchorOf({ viewTop: 120, viewportHeight: 0 })).toBe(120)
  })
})

describe('railFocusOf', () => {
  const offsets = [0, 1000, 2000, 3000]

  it('lights the mark under the reader and fades the rest by distance', () => {
    const focus = railFocusOf({ offsets, viewTop: 0, viewportHeight: 0 })
    expect(focus[0]).toBe(1)
    expect(focus[1]).toBeCloseTo(1 / 3, 5)
    expect(focus[2]).toBe(0)
    expect(focus[3]).toBe(0)
  })

  it('leaves both neighbours between rest and full in the middle of a long turn', () => {
    const viewportHeight = 900
    const focus = railFocusOf({
      offsets: [0, 4000],
      viewTop: 2000 - viewportHeight / 2,
      viewportHeight,
    })
    expect(focus[0]).toBeCloseTo(2 / 3, 5)
    expect(focus[1]).toBeCloseTo(2 / 3, 5)
  })

  it('has nothing to light when the transcript has no marks', () => {
    expect(railFocusOf({ offsets: [], viewTop: 400, viewportHeight: 900 })).toEqual([])
  })
})

describe('railPreviewSizeOf', () => {
  it('sizes the card to three quarters of the padded width and two fifths of the rail span', () => {
    expect(railPreviewSizeOf({ width: 428, band: FULL_BAND })).toEqual({
      width: 321,
      maxHeight: 200,
    })
  })

  it('measures the share against the band, not the whole layer', () => {
    const band = railBandOf({ height: RAIL_HEIGHT, topInset: 96, bottomInset: 154 })
    expect(railPreviewSizeOf({ width: 428, band }).maxHeight).toBe(100)
  })

  it('has no card before the rail measures', () => {
    const band = railBandOf({ height: 0, topInset: 0, bottomInset: 0 })
    expect(railPreviewSizeOf({ width: 0, band })).toEqual({ width: 0, maxHeight: 0 })
  })
})

describe('previewTopOf', () => {
  it('keeps the tallest card of the measured rail on screen', () => {
    const maxHeight = railPreviewSizeOf({ width: 428, band: FULL_BAND }).maxHeight
    expect(previewTopOf({ y: RAIL_HEIGHT, band: FULL_BAND, cardHeight: maxHeight })).toBe(
      RAIL_HEIGHT - maxHeight - RAIL_EDGE_INSET,
    )
  })

  it('centres the card on the finger inside the rail', () => {
    expect(previewTopOf({ y: 250, band: FULL_BAND, cardHeight: 80 })).toBe(210)
    expect(previewTopOf({ y: 0, band: FULL_BAND, cardHeight: 80 })).toBe(RAIL_EDGE_INSET)
    expect(previewTopOf({ y: RAIL_HEIGHT, band: FULL_BAND, cardHeight: 80 })).toBe(
      RAIL_HEIGHT - 80 - RAIL_EDGE_INSET,
    )
  })

  it('clamps the card inside the band above the composer', () => {
    const band = railBandOf({ height: RAIL_HEIGHT, topInset: 96, bottomInset: 200 })
    expect(previewTopOf({ y: 96, band, cardHeight: 80 })).toBe(96 + RAIL_EDGE_INSET)
    expect(previewTopOf({ y: 460, band, cardHeight: 80 })).toBe(300 - 80 - RAIL_EDGE_INSET)
  })
})

describe('railViewPositionOf', () => {
  it('centres a row that fits the viewport', () => {
    expect(railViewPositionOf({ rowHeight: 200, viewportHeight: 600 })).toBe(0.5)
    expect(railViewPositionOf({ rowHeight: undefined, viewportHeight: 600 })).toBe(0.5)
  })

  it('tops a row taller than the viewport', () => {
    expect(railViewPositionOf({ rowHeight: 900, viewportHeight: 600 })).toBe(0)
  })
})

describe('railScrollOffsetOf', () => {
  it('centres the estimated row in the viewport', () => {
    expect(railScrollOffsetOf({ index: 4, rowHeight: 100, viewportHeight: 600 })).toBe(150)
  })

  it('tops an estimated row taller than the viewport', () => {
    expect(railScrollOffsetOf({ index: 4, rowHeight: 700, viewportHeight: 600 })).toBe(2800)
  })

  it('stops at the start of the transcript', () => {
    expect(railScrollOffsetOf({ index: 0, rowHeight: 100, viewportHeight: 600 })).toBe(0)
  })
})

describe('railScrollRetryOf', () => {
  const failure = { index: 40, averageItemLength: 72.4 }

  it('scrolls to the estimated offset and counts the attempt', () => {
    expect(railScrollRetryOf({ failure, attempt: 0, viewportHeight: 900 })).toEqual({
      index: 40,
      offset: 2482,
      attempt: 1,
    })
    expect(railScrollRetryOf({ failure, attempt: 1, viewportHeight: 900 })).toEqual({
      index: 40,
      offset: 2482,
      attempt: 2,
    })
  })

  it('gives up after the retry limit', () => {
    expect(
      railScrollRetryOf({ failure, attempt: RAIL_SCROLL_RETRY_LIMIT, viewportHeight: 900 }),
    ).toBeNull()
    expect(
      railScrollRetryOf({ failure, attempt: RAIL_SCROLL_RETRY_LIMIT + 4, viewportHeight: 900 }),
    ).toBeNull()
  })

  it('estimates nothing before any row measured', () => {
    expect(
      railScrollRetryOf({
        failure: { index: 6, averageItemLength: 0 },
        attempt: 0,
        viewportHeight: 900,
      }),
    ).toEqual({ index: 6, offset: 0, attempt: 1 })
  })
})
