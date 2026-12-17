import type { PaneRect, PaneViewport } from './pane-command'

const SAMPLE_INSET = 1

const CLIPPING_OVERFLOW = new Set(['hidden', 'clip', 'auto', 'scroll'])

export function paneRadiusOf(element: Element): number {
  if (element.closest('[data-slot="preview-stage-device"]') !== null) return 0
  let node = element.parentElement
  while (node !== null) {
    const style = getComputedStyle(node)
    const radius = Number.parseFloat(style.borderBottomLeftRadius) || 0
    if (radius > 0 && CLIPPING_OVERFLOW.has(style.overflowY)) return radius
    node = node.parentElement
  }
  return 0
}

const CORNER_CLEARANCE = 24

// getBoundingClientRect is already in window coordinates, top-left origin with y growing down, so a scrolled panel needs no scroll offset added.
export function windowRectOf(element: Element): PaneRect {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left, y: top, width, height }
}

export function sameRect(a: PaneRect | undefined, b: PaneRect): boolean {
  if (a === undefined) return false
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

const SCALE_TOLERANCE = 0.5

export function paneViewportOf(args: {
  rect: PaneRect
  layout: PaneViewport
}): PaneViewport | undefined {
  const { rect, layout } = args
  if (layout.width <= 0 || layout.height <= 0) return undefined
  const scaled =
    Math.abs(rect.width - layout.width) > SCALE_TOLERANCE ||
    Math.abs(rect.height - layout.height) > SCALE_TOLERANCE
  return scaled ? { width: layout.width, height: layout.height } : undefined
}

export function sameViewport(a: PaneViewport | undefined, b: PaneViewport | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.width === b.width && a.height === b.height
}

export type SamplePoint = { x: number; y: number }

export function samplePointsOf(rect: PaneRect): SamplePoint[] {
  if (rect.width <= SAMPLE_INSET * 2 || rect.height <= SAMPLE_INSET * 2) return []
  const insetX = Math.min(CORNER_CLEARANCE, rect.width / 2)
  const insetY = Math.min(CORNER_CLEARANCE, rect.height / 2)
  const left = rect.x + insetX
  const right = rect.x + rect.width - insetX
  const top = rect.y + insetY
  const bottom = rect.y + rect.height - insetY
  return [
    { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
    { x: left, y: top },
    { x: right, y: top },
    { x: left, y: bottom },
    { x: right, y: bottom },
  ]
}

export function coveredOf(args: {
  slot: Element
  rect: PaneRect
  topAt: (point: SamplePoint) => Element | null
}): boolean {
  return samplePointsOf(args.rect).some((point) => {
    const top = args.topAt(point)
    return top !== null && top !== args.slot && !args.slot.contains(top)
  })
}
