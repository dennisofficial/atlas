import { APP_ROOT_SELECTOR, CURSOR_SELECTOR, OVERLAY_SELECTOR, type HoleRect } from './browser-hole'

const overlaps = ({ a, b }: { a: DOMRect; b: DOMRect }) =>
  b.width > 0 &&
  b.height > 0 &&
  a.left < b.right &&
  a.right > b.left &&
  a.top < b.bottom &&
  a.bottom > b.top

function rootsOf(slot: Element) {
  const app = document.querySelector(APP_ROOT_SELECTOR)
  const roots = new Set<Element>()
  for (const parent of [document.body, app]) {
    if (!parent) continue
    for (const child of parent.children) {
      if (child.contains(slot) || child.contains(app)) continue
      if (parent === app && !app?.contains(slot) && child.clientHeight > 0) continue
      if (child.matches(OVERLAY_SELECTOR) || child.querySelector(OVERLAY_SELECTOR)) continue
      if (child.matches(CURSOR_SELECTOR) || child.querySelector(CURSOR_SELECTOR)) continue
      roots.add(child)
    }
  }
  return roots
}

export function floatingLayers(slot: Element) {
  const bounds = slot.getBoundingClientRect()
  const regions: HoleRect[] = []
  let visible = false
  let moving = false
  const targets = new Set<Element>()
  const measure = (element: Element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    targets.add(element)
    if (style.display === 'none') return
    if (
      element
        .getAnimations?.()
        .some(
          (animation) =>
            animation.playState === 'running' &&
            animation.effect?.getTiming().iterations !== Infinity,
        )
    )
      moving = true
    if (style.opacity === '0') return
    if (overlaps({ a: bounds, b: rect }) && style.visibility === 'visible') {
      visible = true
      if (style.pointerEvents !== 'none' && !element.closest('[inert]')) {
        const { x, y, width, height } = rect
        regions.push({ x, y, width, height })
        if (style.overflow === 'hidden') return
      }
    }
    for (const child of element.children) measure(child)
  }
  for (const root of rootsOf(slot)) measure(root)
  return { regions: visible ? regions : undefined, moving, targets }
}
