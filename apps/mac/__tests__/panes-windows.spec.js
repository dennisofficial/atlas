import { describe, expect, test } from 'bun:test'

import { layersWith, registryWith, RECT, URL_A, URL_B, windowWith } from './pane-fixture.js'

describe('createPaneRegistry binds each cover to its layers', () => {
  test('hands the layers the cover and the browser that belongs to it', () => {
    const layers = layersWith()
    const { registry, at } = registryWith()
    registry.attach({ win: windowWith(), layers })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect([...layers.covers.keys()]).toEqual(['a'])
    expect(layers.covers.get('a').contents).toBe(at('a').contents)
    expect(layers.covers.get('a').cover).not.toBeUndefined()
  })

  test('binds every cover again when the same pages move to another window', () => {
    const second = layersWith()
    const { registry, at } = registryWith()
    registry.attach({ win: windowWith(), layers: layersWith() })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'b', url: URL_B, rect: RECT })
    registry.attach({ win: windowWith(), layers: second })
    expect(second.covers.get('a').contents).toBe(at('a').contents)
    expect(second.covers.get('b').contents).toBe(at('b').contents)
  })

  test('makes the page it shows the one the window focuses', () => {
    const layers = layersWith()
    const { registry } = registryWith()
    registry.attach({ win: windowWith(), layers })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'b', url: URL_B, rect: RECT })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(layers.active).toEqual(['a', 'b', 'a'])
  })

  test('focuses a page for the operator, but never brings a background window forward', () => {
    const { registry, at } = registryWith()
    const win = { ...windowWith(), isFocused: () => win.focused, focused: true }
    registry.attach({ win, layers: layersWith() })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    let focused = 0
    at('a').contents.focus = () => (focused += 1)
    registry.apply({ kind: 'focus', id: 'a' })
    expect(focused).toBe(1)
    win.focused = false
    registry.apply({ kind: 'focus', id: 'a' })
    expect(focused).toBe(1)
  })

  test('presents a page shown before any window was ready once one attaches', () => {
    const layers = layersWith()
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(layers.active).toEqual([])
    registry.attach({ win: windowWith(), layers })
    expect(layers.covers.get('a').contents).toBe(at('a').contents)
  })
})

describe('createPaneRegistry moves presentation between windows', () => {
  test('takes the covers off the window it leaves', () => {
    const first = layersWith()
    const second = layersWith()
    const { registry } = registryWith()
    registry.attach({ win: windowWith(), layers: first })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'b', url: URL_B, rect: RECT })
    registry.attach({ win: windowWith(), layers: second })
    expect(first.removed).toEqual(['a', 'b'])
    expect(second.added).toEqual(['a', 'b'])
  })

  test('leaves the second window presenting when the first one closes', () => {
    const firstWin = windowWith()
    const second = layersWith()
    const { registry } = registryWith()
    registry.attach({ win: firstWin, layers: layersWith() })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.attach({ win: windowWith(), layers: second })
    registry.detach(firstWin)
    registry.apply({ kind: 'overlay', open: true })
    expect(second.overlays).toEqual([true])
    expect(second.removed).toEqual([])
  })

  test('never touches the layers of a window that is already destroyed', () => {
    const dead = layersWith()
    const { registry } = registryWith()
    registry.attach({ win: windowWith({ destroyed: true }), layers: dead })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.detach()
    expect(dead.removed).toEqual([])
  })

  test('continues the tab it already holds when another window asks for it', () => {
    const focused = []
    const { registry } = registryWith(undefined, { focusWindow: (win) => focused.push(win) })
    const first = windowWith()
    registry.attach({ win: first, layers: layersWith() })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(
      registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT }, { win: windowWith() }),
    ).toBe(false)
    expect(focused).toEqual([first])
    expect(registry.size()).toBe(1)
  })
})

describe('createPaneRegistry when the window loads a new app page', () => {
  test('hides the page the old document showed until the new one shows it', () => {
    const presented = []
    const { registry, at } = registryWith(undefined, { onPresented: (id) => presented.push(id) })
    registry.attach({ win: windowWith(), layers: layersWith() })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })

    registry.hideShown()
    expect(at('a').visible).toBe(false)
    expect(presented).toEqual(['a', undefined])
    expect(registry.size()).toBe(1)

    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(at('a').visible).toBe(true)
    expect(at('a').loads).toEqual([URL_A])
  })

  test('has nothing to hide when no page is shown', () => {
    const presented = []
    const { registry } = registryWith(undefined, { onPresented: (id) => presented.push(id) })
    registry.hideShown()
    expect(presented).toEqual([])
  })
})

describe('createPaneRegistry composition', () => {
  test('sends an overlay through the window layers, not a hidden page', () => {
    const layers = layersWith()
    const { registry, at } = registryWith()
    registry.attach({ win: windowWith(), layers })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'overlay', open: true })
    registry.apply({ kind: 'overlay', open: false })
    expect(layers.overlays).toEqual([true, false])
    expect(at('a').visible).toBe(true)
  })

  test('translates the old setObscured into an overlay and keeps the page visible', () => {
    const layers = layersWith()
    const { registry, at } = registryWith()
    registry.attach({ win: windowWith(), layers })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'setObscured', id: 'a', obscured: true })
    expect(layers.overlays).toEqual([true])
    expect(at('a').visible).toBe(true)
  })
})
