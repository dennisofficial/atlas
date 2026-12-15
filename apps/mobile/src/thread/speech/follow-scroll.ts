export enum EFollowScroll {
  None = 'none',
  Up = 'up',
  Down = 'down',
}

export interface IWindowRect {
  top: number
  bottom: number
}

export const followScrollOf = ({
  block,
  visible,
}: {
  block: IWindowRect
  visible: IWindowRect
}): EFollowScroll => {
  if (block.top < visible.top) return EFollowScroll.Up
  if (block.bottom > visible.bottom) return EFollowScroll.Down
  return EFollowScroll.None
}

export const followFocusYOf = ({
  height,
  fraction,
}: {
  height: number
  fraction: number
}): number => {
  if (height <= 0) return 0
  return height * Math.min(1, Math.max(0, fraction))
}
