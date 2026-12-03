export const RAIL_TICK_WIDTH_PX = 12
export const RAIL_PITCH_PX = 20
export const RAIL_MIN_PITCH_PX = 4
export const RAIL_FIT_SHARE = 0.7
export const RAIL_DENSE_TICK_HEIGHT_PX = 1

const RAIL_HOVER_TICK_WIDTH_PX = 40
const RAIL_NEAR_TICK_WIDTH_PX = 24
const RAIL_FAR_TICK_WIDTH_PX = 16
const RAIL_FAR_DISTANCE = 3

export function railFitHeightOf(params: { viewportHeight: number }): number {
  const { viewportHeight } = params
  return Math.floor(viewportHeight * RAIL_FIT_SHARE)
}

export function railPitchOf(params: { count: number; viewportHeight: number }): number {
  const { count, viewportHeight } = params
  if (count < 2 || viewportHeight <= 0) return RAIL_PITCH_PX
  const fit = Math.floor((viewportHeight * RAIL_FIT_SHARE) / count)
  return Math.max(RAIL_MIN_PITCH_PX, Math.min(RAIL_PITCH_PX, fit))
}

export function railDenseOf(params: { count: number; viewportHeight: number }): boolean {
  const { count, viewportHeight } = params
  if (count < 2 || viewportHeight <= 0) return false
  return count * RAIL_MIN_PITCH_PX > railFitHeightOf({ viewportHeight })
}

function railDenseSpanOf(height: number): number {
  return Math.max(1, height - RAIL_DENSE_TICK_HEIGHT_PX)
}

export function railDenseTopOf(params: { index: number; count: number; height: number }): number {
  const { index, count, height } = params
  if (count < 2) return 0
  return (index / (count - 1)) * railDenseSpanOf(height)
}

export function railDenseIndexOf(params: {
  offsetY: number
  count: number
  height: number
}): number {
  const { offsetY, count, height } = params
  if (count < 2) return 0
  const index = Math.round((offsetY / railDenseSpanOf(height)) * (count - 1))
  return Math.min(count - 1, Math.max(0, index))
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
