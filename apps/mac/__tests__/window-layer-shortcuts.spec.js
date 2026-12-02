import { describe, expect, test } from 'bun:test'

import { createWindowLayers } from '../window-layers.js'
import { FakeView, fakeWindow } from './window-layer-fixture.js'

describe('createWindowLayers shortcuts', () => {
  test('offers a browser keydown to the shortcut handler and consumes what it claims', () => {
    const { win, content } = fakeWindow()
    const host = new FakeView()
    content.addChildView(host)
    const calls = []
    const layers = createWindowLayers({
      win,
      View: FakeView,
      onShortcut: (args) => {
        calls.push(args)
        return true
      },
    })
    const handlers = new Map()
    const browser = {
      on: (name, callback) => handlers.set(name, callback),
      off: () => undefined,
    }
    layers.addCover({ id: 'pane:1', view: new FakeView(), contents: browser })
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    handlers.get('before-input-event')(event, { type: 'keyDown', key: 'Tab', control: true })
    expect(calls).toHaveLength(1)
    expect(calls[0].paneId).toBe('pane:1')
    expect(calls[0].contents).toBe(browser)
    expect(event.prevented).toBe(1)
  })

  test('leaves a keydown the shortcut handler does not claim to the page', () => {
    const { win, content } = fakeWindow()
    content.addChildView(new FakeView())
    const layers = createWindowLayers({ win, View: FakeView, onShortcut: () => false })
    const handlers = new Map()
    const browser = {
      on: (name, callback) => handlers.set(name, callback),
      off: () => undefined,
    }
    layers.addCover({ id: 'pane:1', view: new FakeView(), contents: browser })
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    handlers.get('before-input-event')(event, { type: 'keyDown', key: 'Escape' })
    expect(event.prevented).toBe(0)
  })

  test('names only the visible focused pane below an overlay as the target', () => {
    const { win, content } = fakeWindow()
    content.addChildView(new FakeView())
    const layers = createWindowLayers({ win, View: FakeView })
    const handlers = new Map()
    let focused = true
    const browser = {
      on: (name, callback) => handlers.set(name, callback),
      off: () => undefined,
      isFocused: () => focused,
    }
    const cover = new FakeView()
    layers.addCover({ id: 'pane:1', view: cover, contents: browser })
    expect(layers.focusedPaneId()).toBe('pane:1')
    focused = false
    expect(layers.focusedPaneId()).toBeUndefined()
    focused = true
    cover.setVisible(false)
    expect(layers.focusedPaneId()).toBeUndefined()
    cover.setVisible(true)
    layers.setOverlay(true)
    expect(layers.focusedPaneId()).toBeUndefined()
  })
})
