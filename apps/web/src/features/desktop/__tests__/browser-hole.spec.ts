import { describe, expect, test } from 'bun:test'
import type { OverlayElement } from '../browser-hole'

import {
  clipPathOf,
  holePathOf,
  isOpenOverlay,
  openOverlayOf,
  openOverlayAboveSlotOf,
  radiusFrom,
} from '../browser-hole'

const node = (attributes: Record<string, string> = {}, rects = 1) => ({
  getAttribute: (name: string) => attributes[name] ?? null,
  getClientRects: () => Array.from({ length: rects }, () => ({})),
})

const HOST = { x: 0, y: 0, width: 800, height: 600 }

describe('isOpenOverlay', () => {
  test('counts a mounted dialog as open', () => {
    expect(isOpenOverlay(node())).toBe(true)
  })

  test('skips a dialog marked closed, hidden or with no box', () => {
    expect(isOpenOverlay(node({ 'data-closed': '' }))).toBe(false)
    expect(isOpenOverlay(node({ hidden: '' }))).toBe(false)
    expect(isOpenOverlay(node({ 'data-state': 'closed' }))).toBe(false)
    expect(isOpenOverlay(node({}, 0))).toBe(false)
  })

  test('ignores an overlay that contains its own browser slot', () => {
    const sheet = node()
    const dialog = node()
    const containsSlot = (element: OverlayElement) => element === sheet
    expect(
      openOverlayAboveSlotOf({ view: { querySelectorAll: () => [sheet] }, containsSlot }),
    ).toBeNull()
    expect(
      openOverlayAboveSlotOf({ view: { querySelectorAll: () => [sheet, dialog] }, containsSlot }),
    ).toBe(dialog)
  })

  test('reads the first open overlay out of the document', () => {
    const closed = node({ 'data-state': 'closed' })
    const open = node()
    expect(openOverlayOf({ querySelectorAll: () => [closed, open] })).toBe(open)
    expect(openOverlayOf({ querySelectorAll: () => [closed] })).toBeNull()
  })
})

describe('radiusFrom', () => {
  test('reads the pane radius in pixels', () => {
    expect(radiusFrom('14px')).toBe(14)
    expect(radiusFrom('1.5px')).toBe(1.5)
  })

  test('treats a missing or zero radius as square', () => {
    expect(radiusFrom('')).toBe(0)
    expect(radiusFrom('0px')).toBe(0)
  })
})

describe('holePathOf', () => {
  test('cuts a square hole at the slot inside the host', () => {
    expect(holePathOf({ slot: { x: 100, y: 50, width: 200, height: 100 }, host: HOST })).toBe(
      'M0 0H800V600H0ZM100 50V150H300V50Z',
    )
  })

  test('rounds the hole with the pane radius, wound opposite the host', () => {
    expect(
      holePathOf({ slot: { x: 100, y: 50, width: 200, height: 100 }, host: HOST, radius: 14 }),
    ).toBe(
      'M0 0H800V600H0ZM114 50A14 14 0 0 0 100 64V136A14 14 0 0 0 114 150H286A14 14 0 0 0 300 136V64A14 14 0 0 0 286 50Z',
    )
  })

  test('clamps the hole to the host and moves it into host coordinates', () => {
    expect(holePathOf({ slot: { x: 100, y: 700, width: 200, height: 100 }, host: HOST })).toBeNull()
    expect(holePathOf({ slot: { x: 20, y: 30, width: 100, height: 50 }, host: HOST })).toBe(
      'M0 0H800V600H0ZM20 30V80H120V30Z',
    )
  })

  test('drops a hole with no size', () => {
    expect(holePathOf({ slot: { x: 10, y: 10, width: 0, height: 40 }, host: HOST })).toBeNull()
  })
})

describe('clipPathOf', () => {
  test('quotes a path and clears a missing hole', () => {
    expect(clipPathOf('M0 0Z')).toBe('path("M0 0Z")')
    expect(clipPathOf(null)).toBe('')
  })
})
