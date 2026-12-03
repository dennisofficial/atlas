import {
  type PromptMark,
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

export type RailTick = { mark: PromptMark; offset: number; position: number }

export type RailSpan = { offsets: number[]; total: number }

export type RailScrollFailure = { index: number; averageItemLength: number }

export type RailScrollRetry = { index: number; offset: number; attempt: number }

const clamp = ({ value, min, max }: { value: number; min: number; max: number }): number =>
  Math.min(Math.max(value, min), max)

const promptMarkOf = (row: ThreadRow): PromptMark | undefined => {
  if (row.kind !== ERowKind.Message || row.author !== EMessageAuthor.You) return undefined
  const preview = promptPreviewOf(row.text)
  return preview === '' ? undefined : { key: row.id, preview, text: row.text.trim() }
}

export const railMarksOf = (rows: readonly ThreadRow[]): PromptMark[] =>
  rows.flatMap((row) => {
    const mark = promptMarkOf(row)
    return mark === undefined ? [] : [mark]
  })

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

export const railTicksOf = (args: { rows: readonly ThreadRow[]; spans: RailSpan }): RailTick[] => {
  const positions = railPositionsOf({ offsets: args.spans.offsets, total: args.spans.total })
  const ticks: RailTick[] = []
  args.rows.forEach((row, index) => {
    const mark = promptMarkOf(row)
    const offset = args.spans.offsets[index]
    const position = positions[index]
    if (mark === undefined || offset === undefined || position === undefined) return
    ticks.push({ mark, offset, position })
  })
  return ticks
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
