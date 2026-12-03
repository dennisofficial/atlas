import { READING_MEASURE_REM, REM_PX } from '../tokens'

export const RAIL_TICK_WIDTH_PX = 12
export const RAIL_TICK_HEIGHT_PX = 2
export const RAIL_HOVER_TICK_WIDTH_PX = 18
export const RAIL_HOVER_TICK_HEIGHT_PX = 4
export const RAIL_NEAR_TICK_WIDTH_PX = 14
export const RAIL_NEAR_TICK_HEIGHT_PX = 3
export const RAIL_HIT_WIDTH_PX = 28
export const RAIL_RIGHT_INSET_PX = 12
export const RAIL_EDGE_INSET_PX = 8
export const RAIL_COLUMN_GUTTER_MIN_PX = 48
export const RAIL_REST_OPACITY = 0.35

const RAIL_COLUMN_MEASURE_PX = READING_MEASURE_REM * REM_PX

export const RAIL_CARD_WIDTH_PX = 512
export const RAIL_CARD_MAX_HEIGHT_PX = 288
export const RAIL_CARD_GAP_PX = 8

const RAIL_NEAR_DISTANCE = 2

export function railTickTopOf(params: { position: number; railHeight: number }): number {
  const { position, railHeight } = params
  const clamped = Math.min(1, Math.max(0, position))
  return clamped * Math.max(1, railHeight - RAIL_TICK_HEIGHT_PX)
}

export function railTickCentreTopOf(params: {
  position: number
  railHeight: number
  height: number
}): number {
  return railTickTopOf(params) - (params.height - RAIL_TICK_HEIGHT_PX) / 2
}

export function railPositionAtYOf(params: { offsetY: number; railHeight: number }): number {
  const { offsetY, railHeight } = params
  return Math.min(1, Math.max(0, offsetY / Math.max(1, railHeight - RAIL_TICK_HEIGHT_PX)))
}

export function railNearestIndexOf(params: {
  positions: readonly number[]
  offsetY: number
  railHeight: number
}): number | undefined {
  const { positions, offsetY, railHeight } = params
  const first = positions[0]
  if (first === undefined) return undefined
  const target = railPositionAtYOf({ offsetY, railHeight })
  let nearest = 0
  let best = Math.abs(first - target)
  for (let index = 1; index < positions.length; index += 1) {
    const distance = Math.abs((positions[index] ?? first) - target)
    if (distance >= best) continue
    best = distance
    nearest = index
  }
  return nearest
}

export function railFitsInPane(params: { paneWidth: number }): boolean {
  const { paneWidth } = params
  if (paneWidth <= 0) return false
  return (paneWidth - RAIL_COLUMN_MEASURE_PX) / 2 >= RAIL_COLUMN_GUTTER_MIN_PX
}

export function railTickOpacityOf(params: { focus: number }): number {
  const clamped = Math.min(1, Math.max(0, params.focus))
  return RAIL_REST_OPACITY + clamped * (1 - RAIL_REST_OPACITY)
}

export function railTickWidthOf(params: { index: number; hoveredIndex: number | null }): number {
  const { index, hoveredIndex } = params
  if (hoveredIndex === null) return RAIL_TICK_WIDTH_PX
  const distance = Math.abs(index - hoveredIndex)
  if (distance === 0) return RAIL_HOVER_TICK_WIDTH_PX
  if (distance < RAIL_NEAR_DISTANCE) return RAIL_NEAR_TICK_WIDTH_PX
  return RAIL_TICK_WIDTH_PX
}

export function railTickHeightOf(params: { index: number; hoveredIndex: number | null }): number {
  const { index, hoveredIndex } = params
  if (hoveredIndex === null) return RAIL_TICK_HEIGHT_PX
  const distance = Math.abs(index - hoveredIndex)
  if (distance === 0) return RAIL_HOVER_TICK_HEIGHT_PX
  if (distance < RAIL_NEAR_DISTANCE) return RAIL_NEAR_TICK_HEIGHT_PX
  return RAIL_TICK_HEIGHT_PX
}

export function railCardWidthOf(params: { paneWidth: number }): number {
  const room =
    params.paneWidth -
    RAIL_RIGHT_INSET_PX -
    RAIL_HIT_WIDTH_PX -
    RAIL_CARD_GAP_PX -
    RAIL_EDGE_INSET_PX
  return Math.max(0, Math.min(RAIL_CARD_WIDTH_PX, room))
}

export function railCardTopOf(params: {
  tickTop: number
  cardHeight: number
  railHeight: number
}): number {
  const { tickTop, cardHeight, railHeight } = params
  const lowest = Math.max(-RAIL_EDGE_INSET_PX, railHeight - cardHeight)
  return Math.min(lowest, Math.max(-RAIL_EDGE_INSET_PX, tickTop - cardHeight / 2))
}
