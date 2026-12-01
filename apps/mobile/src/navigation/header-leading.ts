import { ESessionsListLayout, type TPosture } from '../layout/posture'
import type { TBarRoom } from './bar-room'

export enum EHeaderLeadingItem {
  Sessions = 'sessions',
}

export const LEAD_GAP = 10
export const HEADER_BUTTON_SLOT = 52
export const HEADER_EDGE_SLACK = 48
export const HEADER_GLASS_INSET = 8
export const HEADER_FIT_SPARE = 8
export const HEADER_TITLE_MIN_WIDTH = 120

export const sessionHeaderLeadingOf = ({
  posture,
  drawerOpen,
}: {
  posture: TPosture
  drawerOpen: boolean
}): EHeaderLeadingItem[] =>
  posture.sessionsList === ESessionsListLayout.Panel && drawerOpen
    ? []
    : [EHeaderLeadingItem.Sessions]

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
}: {
  barWidth: number
  lastRoom: TBarRoom | null
  buttons: number
}): number => {
  const estimate = leadingTitleWidthOf({ barWidth, buttons })
  if (lastRoom === null) return estimate
  return Math.min(estimate, fittedTitleWidthOf({ room: lastRoom, buttons }))
}
