import { describe, expect, test } from 'bun:test'

import { sessionIdOfPane, validCommand } from '../pane-command.js'
import { OTHER_RECT, RECT, registryWith, URL_A, URL_B } from './pane-fixture.js'

describe('validCommand', () => {
  test('accepts a command with no target so a released web build keeps working', () => {
    expect(validCommand({ kind: 'hide' })).toBe(true)
    expect(validCommand({ kind: 'show', url: URL_A, rect: RECT })).toBe(true)
  })

  test('accepts a bottom radius the panel needs, and one it does not', () => {
    expect(validCommand({ kind: 'show', url: URL_A, rect: RECT, radius: 14 })).toBe(true)
    expect(validCommand({ kind: 'setRect', rect: RECT, radius: 0 })).toBe(true)
    expect(validCommand({ kind: 'setRect', rect: RECT, radius: -1 })).toBe(false)
    expect(validCommand({ kind: 'setRect', rect: RECT, radius: '14px' })).toBe(false)
  })

  test('rejects a rect that is not finite and a size that is negative', () => {
    expect(validCommand({ kind: 'setRect', rect: { ...RECT, x: Number.NaN } })).toBe(false)
    expect(
      validCommand({ kind: 'setRect', rect: { ...RECT, width: Number.POSITIVE_INFINITY } }),
    ).toBe(false)
    expect(validCommand({ kind: 'setRect', rect: { ...RECT, height: -1 } })).toBe(false)
    expect(validCommand({ kind: 'show', url: URL_A, rect: { ...RECT, y: '0' } })).toBe(false)
  })

  test('accepts a target id of any string', () => {
    expect(validCommand({ kind: 'hide', id: 'pane:s1:t1' })).toBe(true)
  })

  test('rejects a target id that is not a string', () => {
    expect(validCommand({ kind: 'hide', id: 7 })).toBe(false)
    expect(validCommand({ kind: 'show', url: URL_A, rect: RECT, id: null })).toBe(false)
  })

  test('accepts a close for one target and a close for one session', () => {
    expect(validCommand({ kind: 'close', id: 'pane:s1:t1' })).toBe(true)
    expect(validCommand({ kind: 'closeSession', sessionId: 's1' })).toBe(true)
    expect(validCommand({ kind: 'closeSession', sessionId: '' })).toBe(false)
    expect(validCommand({ kind: 'closeSession' })).toBe(false)
  })

  test('accepts an overlay and a focus', () => {
    expect(validCommand({ kind: 'overlay', open: true })).toBe(true)
    expect(validCommand({ kind: 'overlay', open: true, regions: [] })).toBe(true)
    expect(validCommand({ kind: 'overlay', open: true, regions: [RECT] })).toBe(true)
    expect(validCommand({ kind: 'overlay', open: true, regions: [null] })).toBe(false)
    expect(validCommand({ kind: 'overlay', open: true, regions: [{ ...RECT, width: -1 }] })).toBe(
      false,
    )
    expect(validCommand({ kind: 'overlay', open: false, regions: [] })).toBe(false)
    expect(validCommand({ kind: 'overlay', open: 'yes' })).toBe(false)
    expect(validCommand({ kind: 'focus', id: 'pane:s1:t1' })).toBe(true)
  })

  test('accepts a saved history a new page may restore', () => {
    const history = { entries: [URL_A, URL_B], index: 1 }
    expect(validCommand({ kind: 'show', url: URL_B, rect: RECT, history })).toBe(true)
    expect(
      validCommand({ kind: 'show', url: URL_B, rect: RECT, history: { entries: [], index: 0 } }),
    ).toBe(false)
    expect(
      validCommand({
        kind: 'show',
        url: URL_B,
        rect: RECT,
        history: { entries: [URL_A], index: 1 },
      }),
    ).toBe(false)
  })

  test('accepts a profile only where a pane is created, and only a uuid v4', () => {
    const uuid = '3f7c1a0e-9b2d-4c5f-8a61-2de4c7b09f13'
    expect(validCommand({ kind: 'show', url: URL_A, rect: RECT, profileId: 'default' })).toBe(true)
    expect(validCommand({ kind: 'show', url: URL_A, rect: RECT, profileId: uuid })).toBe(true)
    expect(
      validCommand({ kind: 'show', url: URL_A, rect: RECT, profileId: uuid.toUpperCase() }),
    ).toBe(false)
    expect(validCommand({ kind: 'show', url: URL_A, rect: RECT, profileId: 'work' })).toBe(false)
    expect(validCommand({ kind: 'show', url: URL_A, rect: RECT, profileId: 7 })).toBe(false)
  })
})

describe('sessionIdOfPane', () => {
  test('reads the session out of a pane id even when the session id holds a colon', () => {
    expect(sessionIdOfPane('pane:s1:tab-1')).toBe('s1')
    expect(sessionIdOfPane('pane:s:1:tab-1')).toBe('s:1')
    expect(sessionIdOfPane('tab-1')).toBeUndefined()
    expect(sessionIdOfPane('pane:tab-1')).toBeUndefined()
  })
})

describe('createPaneRegistry shows one page per target', () => {
  test('loads the url once when the same target is shown twice', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'hide', id: 'a' })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(at('a').loads).toEqual([URL_A])
    expect(registry.size()).toBe(1)
  })

  test('shows a target again without reloading a page that redirected itself', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').handlers['did-navigate']({}, 'https://example.com/signed-in')
    registry.apply({ kind: 'hide', id: 'a' })
    registry.apply({ kind: 'show', id: 'a', url: 'https://example.com/signed-in', rect: RECT })
    expect(at('a').loads).toEqual([URL_A])
  })

  test('shows a target again without reloading a page that changed its own address', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').handlers['did-navigate-in-page']({}, 'https://example.com/a#files', true)
    registry.apply({ kind: 'hide', id: 'a' })
    registry.apply({ kind: 'show', id: 'a', url: 'https://example.com/a#files', rect: RECT })
    expect(at('a').loads).toEqual([URL_A])
  })

  test('treats a command without an id as one default target', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', url: URL_A, rect: RECT })
    registry.apply({ kind: 'hide' })
    registry.apply({ kind: 'show', url: URL_A, rect: RECT })
    expect(at('default').loads).toEqual([URL_A])
    expect(registry.size()).toBe(1)
  })

  test('shows a target again without loading a page it already asked for', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'hide', id: 'a' })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: OTHER_RECT })
    expect(at('a').loads).toEqual([URL_A])
    expect(at('a').cover).toEqual(OTHER_RECT)
  })

  test('navigates a target that is shown with an address it was never asked for', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'a', url: URL_B, rect: RECT })
    expect(at('a').loads).toEqual([URL_A, URL_B])
  })

  test('hides the first target when a second one is shown, and reuses rather than reloads', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'b', url: URL_B, rect: RECT })
    expect(at('a').visible).toBe(false)
    expect(at('b').visible).toBe(true)
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(at('a').visible).toBe(true)
    expect(at('b').visible).toBe(false)
    expect(at('a').loads).toEqual([URL_A])
    expect(at('b').loads).toEqual([URL_B])
  })

  test('setRect only touches its own target', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'b', url: URL_B, rect: RECT })
    registry.apply({ kind: 'setRect', id: 'a', rect: OTHER_RECT })
    expect(at('a').cover).toEqual(OTHER_RECT)
    expect(at('b').cover).toEqual(RECT)
  })

  test('clips the pane to the rounded bottom corner and keeps its own top square', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT, radius: 14 })
    expect(at('a').bounds).toEqual({ x: 0, y: 14, width: 704, height: 832 })
    expect(at('a').clip).toEqual({ x: 0, y: -14, width: 704, height: 846 })
    expect(at('a').radius).toBe(14)
    expect(at('a').cover).toEqual(RECT)
  })

  test('squares the corners again when the pane moves to a panel without a radius', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT, radius: 14 })
    registry.apply({ kind: 'setRect', id: 'a', rect: OTHER_RECT, radius: 0 })
    expect(at('a').bounds).toEqual({ ...OTHER_RECT, x: 1, y: 1 })
    expect(at('a').clip).toEqual({ x: -1, y: -1, width: 322, height: 202 })
    expect(at('a').radius).toBe(1)
  })

  test('carries a radius the command leaves out as square corners', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(at('a').bounds).toEqual({ x: 1, y: 1, width: 704, height: 832 })
    expect(at('a').radius).toBe(1)
  })

  test('routes navigation to its own target', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'b', url: URL_B, rect: RECT })
    at('a').entries = [URL_A, URL_B]
    at('a').activeIndex = 1
    registry.apply({ kind: 'back', id: 'a' })
    registry.apply({ kind: 'forward', id: 'a' })
    registry.apply({ kind: 'reload', id: 'a' })
    registry.apply({ kind: 'stop', id: 'a' })
    registry.apply({ kind: 'navigate', id: 'b', url: 'https://example.com/c' })
    expect(at('a').history).toEqual(['back', 'forward', 'reload', 'stop'])
    expect(at('b').loads).toEqual([URL_B, 'https://example.com/c'])
  })

  test('ignores a command for a target it never showed', () => {
    const { registry, released } = registryWith()
    registry.apply({ kind: 'hide', id: 'ghost' })
    registry.apply({ kind: 'setRect', id: 'ghost', rect: RECT })
    registry.apply({ kind: 'navigate', id: 'ghost', url: URL_A })
    expect(registry.size()).toBe(0)
    expect(released).toEqual([])
  })

  test('keeps every tab of a session alive no matter how many are opened', () => {
    const { registry, at, released } = registryWith()
    const ids = Array.from({ length: 40 }, (_, index) => `t${index}`)
    for (const id of ids) registry.apply({ kind: 'show', id, url: URL_A, rect: RECT })
    for (const id of ids) registry.apply({ kind: 'hide', id })
    registry.apply({ kind: 'show', id: 't0', url: URL_A, rect: RECT })
    expect(released).toEqual([])
    expect(registry.size()).toBe(40)
    expect(at('t0').loads).toEqual([URL_A])
    expect(at('t39').loads).toEqual([URL_A])
  })
})
