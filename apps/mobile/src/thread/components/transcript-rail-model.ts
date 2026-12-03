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
export const RAIL_ANCHOR_SHARE = 1 / 3

export type RailTick = { mark: RailPromptMark; offset: number; position: number }

export type RailSpan = { offsets: number[]; total: number }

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

const railSpanOf = (height: number): number =>
  Math.max(0, height - 2 * RAIL_EDGE_INSET - RAIL_TICK_HEIGHT)

export const railTickTopOf = ({ position, height }: { position: number; height: number }): number =>
  RAIL_EDGE_INSET + clamp({ value: position, min: 0, max: 1 }) * railSpanOf(height)

export const railPositionOfY = ({ y, height }: { y: number; height: number }): number => {
  const span = railSpanOf(height)
  if (span <= 0) return 0
  return clamp({ value: (y - RAIL_EDGE_INSET) / span, min: 0, max: 1 })
}

export const nearestRailIndex = (args: {
  positions: readonly number[]
  y: number
  height: number
}): number | undefined => {
  if (args.positions.length === 0) return undefined
  const target = railPositionOfY({ y: args.y, height: args.height })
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
  height: number
}): {
  width: number
  maxHeight: number
} => ({
  width: Math.round(args.width * RAIL_PREVIEW_WIDTH_SHARE),
  maxHeight: Math.round(args.height * RAIL_PREVIEW_HEIGHT_SHARE),
})

export const previewTopOf = (args: { y: number; height: number; cardHeight: number }): number => {
  const max = Math.max(RAIL_EDGE_INSET, args.height - args.cardHeight - RAIL_EDGE_INSET)
  return clamp({ value: args.y - args.cardHeight / 2, min: RAIL_EDGE_INSET, max })
}

export const railScrollRetryOf = (args: {
  failure: RailScrollFailure
  attempt: number
}): RailScrollRetry | null => {
  if (args.attempt >= RAIL_SCROLL_RETRY_LIMIT) return null
  return {
    index: args.failure.index,
    offset: Math.round(args.failure.averageItemLength * args.failure.index),
    attempt: args.attempt + 1,
  }
}
