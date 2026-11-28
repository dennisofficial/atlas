import { HEADER_TITLE_MIN_WIDTH } from './header-leading'

export type TBarSlot = { barWidth: number; minX: number; maxX: number }

export type TPillPlacement = { frameWidth: number; offset: number; width: number }

const usableSlotOf = (slot: TBarSlot | null): TBarSlot | null =>
  slot !== null && slot.barWidth > 0 && slot.maxX > slot.minX ? slot : null

export const pillPlacementOf = ({
  slot,
  estimatedWidth,
}: {
  slot: TBarSlot | null
  estimatedWidth: number
}): TPillPlacement => {
  const usable = usableSlotOf(slot)
  if (usable === null) return { frameWidth: estimatedWidth, offset: 0, width: estimatedWidth }
  const edge = Math.max(0, Math.min(usable.minX, usable.barWidth - usable.maxX))
  return {
    frameWidth: usable.barWidth - 2 * edge,
    offset: usable.minX - edge,
    width: Math.max(HEADER_TITLE_MIN_WIDTH, usable.maxX - usable.minX),
  }
}
