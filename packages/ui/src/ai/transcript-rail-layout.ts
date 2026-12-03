export const RAIL_TICK_WIDTH_PX = 12
export const RAIL_PITCH_PX = 20
export const RAIL_MIN_PITCH_PX = 4
export const RAIL_FIT_SHARE = 0.7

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

export function railTickWidthOf(params: { index: number; hoveredIndex: number | null }): number {
  const { index, hoveredIndex } = params
  if (hoveredIndex === null) return RAIL_TICK_WIDTH_PX
  const distance = Math.abs(index - hoveredIndex)
  if (distance === 0) return RAIL_HOVER_TICK_WIDTH_PX
  if (distance === 1) return RAIL_NEAR_TICK_WIDTH_PX
  if (distance < RAIL_FAR_DISTANCE) return RAIL_FAR_TICK_WIDTH_PX
  return RAIL_TICK_WIDTH_PX
}
