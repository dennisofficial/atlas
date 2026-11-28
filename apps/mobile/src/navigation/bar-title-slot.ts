import { HEADER_EDGE_SLACK, HEADER_TITLE_MIN_WIDTH } from './header-leading'

export type TBarSlot = { barWidth: number; minX: number; maxX: number }

export type TPillPlacement = { frameWidth: number; offset: number; width: number }

const TITLE_GUTTER = HEADER_EDGE_SLACK / 2

const usableSlotOf = (slot: TBarSlot | null): TBarSlot | null =>
  slot !== null && slot.barWidth > HEADER_EDGE_SLACK && slot.maxX > slot.minX ? slot : null

export const pillPlacementOf = ({
  slot,
  estimatedWidth,
}: {
  slot: TBarSlot | null
  estimatedWidth: number
}): TPillPlacement => {
  const usable = usableSlotOf(slot)
  if (usable === null) return { frameWidth: estimatedWidth, offset: 0, width: estimatedWidth }
  const frameWidth = usable.barWidth - HEADER_EDGE_SLACK
  const offset = Math.max(0, usable.minX - TITLE_GUTTER)
  const end = Math.min(frameWidth, usable.maxX - TITLE_GUTTER)
  return { frameWidth, offset, width: Math.max(HEADER_TITLE_MIN_WIDTH, end - offset) }
}
