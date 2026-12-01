export const DETAILS_CARD_MAX_WIDTH = 360
export const DETAILS_CARD_MARGIN = 12
export const DETAILS_CARD_TOP_GAP = 8

export type TDetailsCardFrame = {
  top: number
  right: number
  width: number
  maxHeight: number
}

export const detailsCardFrameOf = ({
  screenWidth,
  screenHeight,
  headerBottom,
  bottomInset,
  sideInset,
}: {
  screenWidth: number
  screenHeight: number
  headerBottom: number
  bottomInset: number
  sideInset: number
}): TDetailsCardFrame => {
  const top = headerBottom + DETAILS_CARD_TOP_GAP
  return {
    top,
    right: DETAILS_CARD_MARGIN + sideInset,
    width: Math.max(0, Math.min(DETAILS_CARD_MAX_WIDTH, screenWidth - 2 * DETAILS_CARD_MARGIN)),
    maxHeight: Math.max(0, screenHeight - top - bottomInset - DETAILS_CARD_MARGIN),
  }
}
