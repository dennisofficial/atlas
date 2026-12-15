export type Rect = { top: number; bottom: number }

export type RevealSentence = (args: { element: Element; key: string }) => void

export const REVEAL_MARGIN_PX = 24

export function shouldRevealSentence(args: {
  target: Rect
  viewport: Rect
  margin: number
}): boolean {
  const { target, viewport, margin } = args
  const inside = target.top >= viewport.top + margin && target.bottom <= viewport.bottom - margin
  return !inside
}
