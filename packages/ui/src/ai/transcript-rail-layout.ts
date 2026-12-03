import { READING_MEASURE_REM, REM_PX } from '../tokens'

export const RAIL_TICK_WIDTH_PX = 12
export const RAIL_PITCH_PX = 10
export const RAIL_MIN_PITCH_PX = 4
export const RAIL_FIT_SHARE = 0.7
export const RAIL_COLUMN_GUTTER_MIN_PX = 48
export const RAIL_REST_OPACITY = 0.35

const RAIL_COLUMN_MEASURE_PX = READING_MEASURE_REM * REM_PX

export const RAIL_CARD_WIDTH_PX = 512
export const RAIL_CARD_MAX_HEIGHT_PX = 288
export const RAIL_CARD_INSET_PX = 8
export const RAIL_CARD_MIN_LEFT_PX = 76

const RAIL_HOVER_TICK_WIDTH_PX = 40
const RAIL_NEAR_TICK_WIDTH_PX = 24
const RAIL_FAR_TICK_WIDTH_PX = 16
const RAIL_FAR_DISTANCE = 3

export function railPitchOf(params: { count: number; viewportHeight: number }): number {
  const { count, viewportHeight } = params
  if (count < 2 || viewportHeight <= 0) return RAIL_PITCH_PX
  const fit = Math.floor((viewportHeight * RAIL_FIT_SHARE) / count)
  return Math.max(RAIL_MIN_PITCH_PX, Math.min(RAIL_PITCH_PX, fit))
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
  if (distance === 1) return RAIL_NEAR_TICK_WIDTH_PX
  if (distance < RAIL_FAR_DISTANCE) return RAIL_FAR_TICK_WIDTH_PX
  return RAIL_TICK_WIDTH_PX
}

export function railCardWidthOf(params: { paneWidth: number }): number {
  const room = params.paneWidth - RAIL_CARD_MIN_LEFT_PX
  return Math.max(0, Math.min(RAIL_CARD_WIDTH_PX, room))
}

export function railCardTopOf(params: {
  index: number
  count: number
  pitch: number
  paneHeight: number
  cardHeight: number
}): number {
  const { index, count, pitch, paneHeight, cardHeight } = params
  const railTop = (paneHeight - count * pitch) / 2
  const centre = railTop + index * pitch + pitch / 2
  const lowest = Math.max(RAIL_CARD_INSET_PX, paneHeight - cardHeight - RAIL_CARD_INSET_PX)
  return Math.min(lowest, Math.max(RAIL_CARD_INSET_PX, centre - cardHeight / 2)) - railTop
}
