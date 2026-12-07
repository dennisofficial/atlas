export const SWIPE_THRESHOLD_PX = 50

export const steppedIndex = (args: { index: number; count: number; delta: number }): number =>
  Math.min(Math.max(args.index + args.delta, 0), Math.max(args.count - 1, 0))

export const canStep = (args: { index: number; count: number; delta: number }): boolean =>
  steppedIndex(args) !== args.index

export const counterLabelOf = (args: { index: number; count: number }): string | null =>
  args.count < 2 ? null : `${args.index + 1} / ${args.count}`

export const keyDeltaOf = (key: string): number => {
  if (key === 'ArrowLeft') return -1
  if (key === 'ArrowRight') return 1
  return 0
}

export const swipeDeltaOf = (args: { dx: number; dy: number; zoomed: boolean }): number => {
  if (args.zoomed) return 0
  if (Math.abs(args.dx) < SWIPE_THRESHOLD_PX || Math.abs(args.dx) <= Math.abs(args.dy)) return 0
  return args.dx < 0 ? 1 : -1
}
