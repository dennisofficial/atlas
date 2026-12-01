export type ZoomView = { scale: number; x: number; y: number }

export type ZoomBounds = {
  stageWidth: number
  stageHeight: number
  imageWidth: number
  imageHeight: number
}

export type ZoomPoint = { x: number; y: number }

export const FIT_VIEW: ZoomView = { scale: 1, x: 0, y: 0 }
export const MIN_SCALE = 1
export const MAX_SCALE = 8
export const STEP_FACTOR = 1.5
export const DOUBLE_CLICK_SCALE = 2.5

const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))

const clampAxis = (args: { offset: number; scaled: number; stage: number }): number => {
  const slack = Math.max(0, (args.scaled - args.stage) / 2)
  return Math.min(slack, Math.max(-slack, args.offset))
}

export function clampView(args: { view: ZoomView; bounds: ZoomBounds }): ZoomView {
  const scale = clampScale(args.view.scale)
  if (scale === MIN_SCALE) return FIT_VIEW
  const { bounds } = args
  return {
    scale,
    x: clampAxis({
      offset: args.view.x,
      scaled: bounds.imageWidth * scale,
      stage: bounds.stageWidth,
    }),
    y: clampAxis({
      offset: args.view.y,
      scaled: bounds.imageHeight * scale,
      stage: bounds.stageHeight,
    }),
  }
}

export function zoomAt(args: {
  view: ZoomView
  scale: number
  at: ZoomPoint
  bounds: ZoomBounds
}): ZoomView {
  const { view, at } = args
  const scale = clampScale(args.scale)
  const ratio = scale / view.scale
  return clampView({
    view: { scale, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio },
    bounds: args.bounds,
  })
}

export function panBy(args: { view: ZoomView; by: ZoomPoint; bounds: ZoomBounds }): ZoomView {
  return clampView({
    view: { ...args.view, x: args.view.x + args.by.x, y: args.view.y + args.by.y },
    bounds: args.bounds,
  })
}

export const wheelFactorOf = (args: { deltaY: number; pinch: boolean }): number =>
  Math.exp(-args.deltaY * (args.pinch ? 0.01 : 0.002))

export const zoomLabelOf = (view: ZoomView): string => `${Math.round(view.scale * 100)}%`
