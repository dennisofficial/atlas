export const NEAR_BOTTOM_PX = 80

export type TScrollMetrics = {
  contentOffset: { y: number }
  contentSize: { height: number }
  layoutMeasurement: { height: number }
}

export enum EScrollGesture {
  None = 'none',
  Dragging = 'dragging',
  Gliding = 'gliding',
}

export enum EScrollSignal {
  BeginDrag = 'begin-drag',
  EndDrag = 'end-drag',
  BeginMomentum = 'begin-momentum',
  EndMomentum = 'end-momentum',
  JumpToTail = 'jump-to-tail',
}

export type TTailFollow = { following: boolean; gesture: EScrollGesture }

export const FOLLOWING_TAIL: TTailFollow = { following: true, gesture: EScrollGesture.None }

export const distanceFromBottom = ({
  contentOffset,
  contentSize,
  layoutMeasurement,
}: TScrollMetrics): number => contentSize.height - (contentOffset.y + layoutMeasurement.height)

export const followsTailAfterUserScroll = (
  metrics: TScrollMetrics,
  nearBottomPx: number = NEAR_BOTTOM_PX,
): boolean => distanceFromBottom(metrics) < nearBottomPx

export const tailFollowAfter = (args: {
  state: TTailFollow
  signal: EScrollSignal
  metrics: TScrollMetrics
  nearBottomPx?: number | undefined
}): TTailFollow => {
  const { state, signal, metrics, nearBottomPx } = args
  if (signal === EScrollSignal.JumpToTail) return FOLLOWING_TAIL
  if (signal === EScrollSignal.BeginDrag)
    return { following: false, gesture: EScrollGesture.Dragging }
  if (signal === EScrollSignal.BeginMomentum) {
    return { following: false, gesture: EScrollGesture.Gliding }
  }
  if (signal === EScrollSignal.EndDrag) {
    return {
      following: followsTailAfterUserScroll(metrics, nearBottomPx),
      gesture: EScrollGesture.None,
    }
  }
  if (state.gesture !== EScrollGesture.Gliding) return state
  return {
    following: followsTailAfterUserScroll(metrics, nearBottomPx),
    gesture: EScrollGesture.None,
  }
}

export const PIN_SLOP_PX = 1

export type TTailPin = { offset: number; contentHeight: number; viewportHeight: number }

export const pinOffsetOf = ({
  offset,
  contentHeight,
  viewportHeight,
  nativeBottom,
}: TTailPin & { nativeBottom: number }): number | undefined => {
  const scrollable = contentHeight + nativeBottom
  if (scrollable <= viewportHeight) return undefined
  const bottom = scrollable - viewportHeight
  return Math.abs(bottom - offset) < PIN_SLOP_PX ? undefined : bottom
}

export const hasMeasuredLayout = ({
  contentHeight,
  viewportHeight,
}: Pick<TTailPin, 'contentHeight' | 'viewportHeight'>): boolean =>
  contentHeight > 0 && viewportHeight > 0

export const fillsViewport = ({
  contentHeight,
  viewportHeight,
}: Pick<TTailPin, 'contentHeight' | 'viewportHeight'>): boolean => contentHeight >= viewportHeight

export const showsScrollToEnd = ({
  following,
  hasRows,
  pin,
  nativeBottom,
}: {
  following: boolean
  hasRows: boolean
  pin: TTailPin
  nativeBottom: number
}): boolean => {
  if (!hasRows) return false
  if (following) return false
  if (!hasMeasuredLayout(pin)) return false
  const scrollable = pin.contentHeight + nativeBottom
  if (scrollable <= pin.viewportHeight) return false
  return scrollable - pin.viewportHeight - pin.offset >= NEAR_BOTTOM_PX
}
