import type { TBarRoom } from './bar-room'

export const LEAD_GAP = 10
export const HEADER_BUTTON_WIDTH = 48
export const HEADER_ITEM_GAP = 12
export const HEADER_BUTTON_SLOT = HEADER_BUTTON_WIDTH + HEADER_ITEM_GAP
export const HEADER_EDGE_SLACK = 48
export const HEADER_GLASS_INSET = 8
export const HEADER_FIT_SPARE = 8
export const HEADER_TITLE_MIN_WIDTH = 120

export const leadingTitleWidthOf = ({
  barWidth,
  buttons,
}: {
  barWidth: number
  buttons: number
}): number =>
  Math.max(HEADER_TITLE_MIN_WIDTH, barWidth - HEADER_BUTTON_SLOT * buttons - HEADER_EDGE_SLACK)

export const fittedTitleWidthOf = ({
  room,
  buttons,
}: {
  room: TBarRoom
  buttons: number
}): number =>
  Math.max(
    HEADER_TITLE_MIN_WIDTH,
    room.barWidth -
      Math.max(room.leading, room.safeLeading, room.occludedLeading) -
      Math.max(room.trailing, room.safeTrailing, room.occludedTrailing) -
      HEADER_BUTTON_SLOT * buttons -
      HEADER_GLASS_INSET -
      HEADER_FIT_SPARE,
  )

export const unmeasuredTitleWidthOf = ({
  barWidth,
  lastRoom,
  buttons,
  safeStart = false,
}: {
  barWidth: number
  lastRoom: TBarRoom | null
  buttons: number
  safeStart?: boolean
}): number => {
  const estimate = leadingTitleWidthOf({ barWidth, buttons })
  if (lastRoom === null) return safeStart ? HEADER_TITLE_MIN_WIDTH : estimate
  const fitted = fittedTitleWidthOf({ room: lastRoom, buttons })
  if (safeStart) return lastRoom.barWidth === barWidth ? fitted : HEADER_TITLE_MIN_WIDTH
  return Math.min(estimate, fitted)
}

export const titleSlotTrailingInsetOf = ({
  room,
  buttons,
}: {
  room: TBarRoom
  buttons: number
}): number =>
  Math.max(0, room.occludedTrailing - room.trailing) +
  HEADER_BUTTON_SLOT * buttons +
  HEADER_FIT_SPARE
