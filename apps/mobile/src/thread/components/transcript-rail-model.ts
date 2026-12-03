import type { PromptMark, RecordEvent } from '@dltech/atlas-core'
import { type RailPromptMark, railPromptMarksOf } from '@dltech/atlas-client/stream'
import {
  promptPreviewOf,
  railFocusOf as railFocusAround,
  railPositionsOf,
} from '@dltech/atlas-client/transcript'

import { EMessageAuthor, ERowKind, type ThreadRow } from '../row-types'

export const RAIL_TICK_HEIGHT = 3
export const RAIL_TICK_WIDTH = 12
export const RAIL_TICK_SCRUB_WIDTH = 18
export const RAIL_TICK_SCRUB_HEIGHT = 5
export const RAIL_EDGE_INSET = 10
export const RAIL_HIT_WIDTH = 28
export const RAIL_HIDE_MS = 1500
export const RAIL_VIEWPORT_PUBLISH_MS = 120
export const RAIL_PREVIEW_WIDTH_SHARE = 0.75
export const RAIL_PREVIEW_HEIGHT_SHARE = 0.4
export const RAIL_FALLBACK_ROW_HEIGHT = 72
export const RAIL_SCROLL_RETRY_LIMIT = 3
export const RAIL_SCROLL_RETRY_MS = 60
export const RAIL_ANCHOR_SHARE = 1 / 2

export type RailTick = { mark: RailPromptMark; offset: number; position: number }

export type RailSpan = { offsets: number[]; total: number }

export type RailBand = { top: number; bottom: number }

export type RailScrollFailure = { index: number; averageItemLength: number }

export type RailScrollRetry = { index: number; offset: number; attempt: number }

const clamp = ({ value, min, max }: { value: number; min: number; max: number }): number =>
  Math.min(Math.max(value, min), max)

const ROW_MARK_SEQ = 0

const rowMarkOf = (row: ThreadRow): RailPromptMark | undefined => {
  if (row.kind !== ERowKind.Message || row.author !== EMessageAuthor.You) return undefined
  const preview = promptPreviewOf(row.text)
  if (preview === '') return undefined
  return { key: row.id, seq: ROW_MARK_SEQ, preview, text: row.text.trim(), loaded: true }
}

export const railRowMarksOf = (rows: readonly ThreadRow[]): RailPromptMark[] =>
  rows.flatMap((row) => rowMarkOf(row) ?? [])

export const railMarksOf = (args: {
  prompts: readonly PromptMark[]
  events: readonly RecordEvent[]
  rows: readonly ThreadRow[]
}): RailPromptMark[] =>
  args.prompts.length === 0
    ? railRowMarksOf(args.rows)
    : railPromptMarksOf({ prompts: args.prompts, events: args.events })

export const railSpansOf = (args: {
  rows: readonly ThreadRow[]
  heights: ReadonlyMap<string, number>
}): RailSpan => {
  const known = args.rows.flatMap((row) => {
    const height = args.heights.get(row.id)
    return height === undefined ? [] : [height]
  })
  const fallback =
    known.length === 0
      ? RAIL_FALLBACK_ROW_HEIGHT
      : known.reduce((sum, height) => sum + height, 0) / known.length
  const offsets: number[] = []
  let total = 0
  for (const row of args.rows) {
    offsets.push(total)
    total += args.heights.get(row.id) ?? fallback
  }
  return { offsets, total }
}

const markGapOf = (offsets: readonly number[]): number => {
  const first = offsets[0]
  const last = offsets[offsets.length - 1]
  if (first === undefined || last === undefined || offsets.length < 2)
    return RAIL_FALLBACK_ROW_HEIGHT
  const gap = (last - first) / (offsets.length - 1)
  return gap > 0 ? gap : RAIL_FALLBACK_ROW_HEIGHT
}

export const railTicksOf = (args: {
  marks: readonly RailPromptMark[]
  rows: readonly ThreadRow[]
  spans: RailSpan
}): RailTick[] => {
  const indexByKey = new Map(args.rows.map((row, index) => [row.id, index]))
  const offsets = args.marks.map((mark) => {
    const index = indexByKey.get(mark.key)
    return index === undefined ? undefined : args.spans.offsets[index]
  })
  const placed = offsets.flatMap((offset) => (offset === undefined ? [] : [offset]))
  const gap = markGapOf(placed)
  const floor = -gap * (offsets.length - placed.length)
  let next = floor
  const resolved = offsets.map((offset) => {
    if (offset !== undefined) return offset
    const estimate = next
    next += gap
    return estimate
  })
  const positions = railPositionsOf({
    offsets: resolved.map((offset) => offset - floor),
    total: args.spans.total - floor,
  })
  return args.marks.flatMap((mark, index) => {
    const offset = resolved[index]
    const position = positions[index]
    return offset === undefined || position === undefined ? [] : [{ mark, offset, position }]
  })
}

export const railWindowTopOf = (args: {
  rows: readonly ThreadRow[]
  spans: RailSpan
  rowId: string | undefined
}): number => {
  if (args.rowId === undefined) return 0
  const index = args.rows.findIndex((row) => row.id === args.rowId)
  return index <= 0 ? 0 : (args.spans.offsets[index] ?? 0)
}

export const railBandOf = (args: {
  height: number
  topInset: number
  bottomInset: number
}): RailBand => {
  const top = clamp({ value: args.topInset, min: 0, max: args.height })
  return {
    top,
    bottom: clamp({
      value: Math.max(top, args.height - args.bottomInset),
      min: 0,
      max: args.height,
    }),
  }
}

const railSpanOf = (band: RailBand): number =>
  Math.max(0, band.bottom - band.top - 2 * RAIL_EDGE_INSET - RAIL_TICK_HEIGHT)

export const railTickTopOf = (args: { position: number; band: RailBand }): number =>
  args.band.top +
  RAIL_EDGE_INSET +
  clamp({ value: args.position, min: 0, max: 1 }) * railSpanOf(args.band)

export const railPositionOfY = (args: { y: number; band: RailBand }): number => {
  const span = railSpanOf(args.band)
  if (span <= 0) return 0
  return clamp({ value: (args.y - args.band.top - RAIL_EDGE_INSET) / span, min: 0, max: 1 })
}

export const nearestRailIndex = (args: {
  positions: readonly number[]
  y: number
  band: RailBand
}): number | undefined => {
  if (args.positions.length === 0) return undefined
  const target = railPositionOfY({ y: args.y, band: args.band })
  let nearest = 0
  for (let index = 1; index < args.positions.length; index += 1) {
    const distance = Math.abs((args.positions[index] ?? 0) - target)
    if (distance < Math.abs((args.positions[nearest] ?? 0) - target)) nearest = index
  }
  return nearest
}

export const railAnchorOf = (args: { viewTop: number; viewportHeight: number }): number =>
  args.viewTop + args.viewportHeight * RAIL_ANCHOR_SHARE

export const railFocusOf = (args: {
  offsets: readonly number[]
  viewTop: number
  viewportHeight: number
}): number[] =>
  railFocusAround({
    offsets: args.offsets,
    anchor: railAnchorOf({ viewTop: args.viewTop, viewportHeight: args.viewportHeight }),
  })

export const railPreviewSizeOf = (args: {
  width: number
  band: RailBand
}): {
  width: number
  maxHeight: number
} => ({
  width: Math.round(args.width * RAIL_PREVIEW_WIDTH_SHARE),
  maxHeight: Math.round(Math.max(0, args.band.bottom - args.band.top) * RAIL_PREVIEW_HEIGHT_SHARE),
})

export const previewTopOf = (args: { y: number; band: RailBand; cardHeight: number }): number => {
  const min = args.band.top + RAIL_EDGE_INSET
  const max = Math.max(min, args.band.bottom - args.cardHeight - RAIL_EDGE_INSET)
  return clamp({ value: args.y - args.cardHeight / 2, min, max })
}

export const railViewPositionOf = (args: {
  rowHeight: number | undefined
  viewportHeight: number
}): number =>
  args.rowHeight !== undefined && args.viewportHeight > 0 && args.rowHeight > args.viewportHeight
    ? 0
    : 0.5

export const railScrollOffsetOf = (args: {
  index: number
  rowHeight: number
  viewportHeight: number
}): number => {
  const viewPosition = railViewPositionOf({
    rowHeight: args.rowHeight,
    viewportHeight: args.viewportHeight,
  })
  return Math.max(
    0,
    Math.round(args.rowHeight * args.index + viewPosition * (args.rowHeight - args.viewportHeight)),
  )
}

export const railScrollRetryOf = (args: {
  failure: RailScrollFailure
  attempt: number
  viewportHeight: number
}): RailScrollRetry | null => {
  if (args.attempt >= RAIL_SCROLL_RETRY_LIMIT) return null
  return {
    index: args.failure.index,
    offset: railScrollOffsetOf({
      index: args.failure.index,
      rowHeight: args.failure.averageItemLength,
      viewportHeight: args.viewportHeight,
    }),
    attempt: args.attempt + 1,
  }
}
