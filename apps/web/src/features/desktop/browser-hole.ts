export const SLOT_SELECTOR = '[data-native-browser-slot]'
export const APP_ROOT_SELECTOR = '[data-app-root]'

export const OVERLAY_SELECTOR = [
  '[data-slot="dialog-content"]',
  '[data-slot="alert-dialog-content"]',
  '[data-slot="sheet-content"]',
  '[data-slot="popover-content"]',
  '[data-slot="dropdown-menu-content"]',
  '[data-slot="select-content"]',
  '[data-slot="combobox-content"]',
  '[data-slot="context-menu-content"]',
].join(',')

export const CURSOR_SELECTOR = '[data-atlas-browser-cursor]'

export type OverlayElement = {
  getAttribute(name: string): string | null
  getClientRects(): ArrayLike<unknown>
}

export type OverlayQuery = {
  querySelectorAll(selector: string): ArrayLike<OverlayElement>
  querySelector?(selector: string): OverlayElement | null
}

export type HoleRect = { x: number; y: number; width: number; height: number }

const CLOSED_ATTRIBUTES = ['hidden', 'data-closed']

export function isOpenOverlay(element: OverlayElement | null): boolean {
  if (element === null) return false
  if (CLOSED_ATTRIBUTES.some((name) => element.getAttribute(name) !== null)) return false
  if (element.getAttribute('data-state') === 'closed') return false
  return element.getClientRects().length > 0
}

export function openOverlayAboveSlotOf(args: {
  view: OverlayQuery
  containsSlot: (element: OverlayElement) => boolean
}): OverlayElement | null {
  for (const element of Array.from(args.view.querySelectorAll(OVERLAY_SELECTOR))) {
    if (isOpenOverlay(element) && !args.containsSlot(element)) return element
  }
  return null
}

export function openOverlayOf(view: OverlayQuery): OverlayElement | null {
  return openOverlayAboveSlotOf({ view, containsSlot: () => false })
}

export function radiusFrom(value: string): number {
  const size = Number.parseFloat(value)
  return Number.isFinite(size) && size > 0 ? size : 0
}

const round = (value: number) => Math.round(value * 100) / 100

function roundedOutline(rect: HoleRect, radius: number): string {
  const x = round(rect.x)
  const y = round(rect.y)
  const right = round(rect.x + rect.width)
  const bottom = round(rect.y + rect.height)
  const r = round(Math.min(radius, rect.width / 2, rect.height / 2))
  if (r === 0) {
    return `M${x} ${y}V${bottom}H${right}V${y}Z`
  }
  return [
    `M${round(x + r)} ${y}`,
    `A${r} ${r} 0 0 0 ${x} ${round(y + r)}`,
    `V${round(bottom - r)}`,
    `A${r} ${r} 0 0 0 ${round(x + r)} ${bottom}`,
    `H${round(right - r)}`,
    `A${r} ${r} 0 0 0 ${right} ${round(bottom - r)}`,
    `V${round(y + r)}`,
    `A${r} ${r} 0 0 0 ${round(right - r)} ${y}`,
    'Z',
  ].join('')
}

export function holePathOf(args: {
  slot: HoleRect
  host: HoleRect
  radius?: number
}): string | null {
  const { slot, host } = args
  const left = Math.max(slot.x - host.x, 0)
  const top = Math.max(slot.y - host.y, 0)
  const right = Math.min(slot.x - host.x + slot.width, host.width)
  const bottom = Math.min(slot.y - host.y + slot.height, host.height)
  const width = right - left
  const height = bottom - top
  if (width <= 0 || height <= 0) return null
  const outer = `M0 0H${round(host.width)}V${round(host.height)}H0Z`
  const inner = roundedOutline({ x: left, y: top, width, height }, args.radius ?? 0)
  return `${outer}${inner}`
}

export function clipPathOf(path: string | null): string {
  return path === null ? '' : `path("${path}")`
}
