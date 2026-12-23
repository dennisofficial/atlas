import { describe, expect, test } from 'bun:test'

import { asAgentKey, asAgentPointer } from '../browser-agent-input.js'
import { createWindowLayers } from '../window-layers.js'
import { FakeView, fakeWindow } from './window-layer-fixture.js'

const contentsOf = (name, calls) => {
  const handlers = new Map()
  return {
    focused: false,
    isFocused() {
      return this.focused
    },
    focus: () => calls.push(name),
    on: (event, handler) => handlers.set(event, handler),
    off: (event) => handlers.delete(event),
    mouse: (type = 'mouseDown') => handlers.get('before-mouse-event')({}, { type }),
    key: (key) => handlers.get('before-input-event')({}, { type: 'keyDown', key }),
  }
}

const setup = () => {
  const calls = []
  const shortcuts = []
  const { win, content } = fakeWindow()
  win.focused = true
  win.isFocused = () => win.focused
  const host = contentsOf('host', calls)
  content.addChildView(new FakeView(host))
  const layers = createWindowLayers({
    win,
    View: FakeView,
    onShortcut: ({ input }) => shortcuts.push(input.key),
  })
  const add = (id) => {
    const contents = contentsOf(id, calls)
    contents.view = new FakeView()
    layers.addCover({ id, view: contents.view, contents })
    return contents
  }
  const toggleOverlay = () => {
    layers.setOverlay(true)
    layers.setOverlay(false)
  }
  return { calls, shortcuts, win, host, layers, add, toggleOverlay }
}

describe('keyboard focus while an agent drives the browser', () => {
  test('keeps focus in the composer when an agent closes a tab', () => {
    const { calls, host, layers, add } = setup()
    add('a')
    add('b')
    host.focused = true
    layers.removeCover('b')
    expect(calls).toEqual([])
  })

  test('keeps focus in the page being read when a background tab closes', () => {
    const { calls, layers, add } = setup()
    add('a').focused = true
    add('b')
    layers.setBelow('b')
    layers.removeCover('b')
    expect(calls).toEqual([])
  })

  test('hands focus to the next page when the focused tab closes', () => {
    const { calls, layers, add } = setup()
    add('a')
    add('b').focused = true
    layers.removeCover('b')
    expect(calls).toEqual(['a'])
  })

  test('returns to the composer after an overlay, whatever the agent clicked or pressed', async () => {
    const { calls, shortcuts, host, add, toggleOverlay } = setup()
    const page = add('a')
    host.mouse()
    await asAgentPointer({ contents: page, send: () => page.mouse() })
    await asAgentKey({ contents: page, key: 'Escape', send: () => page.key('Escape') })
    toggleOverlay()
    expect(calls).toEqual(['host'])
    expect(shortcuts).toEqual([])
  })

  test('still hears the operator while an agent key is on its way', async () => {
    const { calls, shortcuts, host, add, toggleOverlay } = setup()
    const page = add('a')
    host.mouse()
    await asAgentKey({ contents: page, key: 'x', send: () => page.key('Escape') })
    toggleOverlay()
    expect(shortcuts).toEqual(['Escape'])
    expect(calls).toEqual(['host', 'a'])
  })

  test('returns to the shown page, not to a hidden tab, after a background open', () => {
    const { calls, layers, add, toggleOverlay } = setup()
    const shown = add('shown')
    add('hidden').view.setVisible(false)
    layers.setActive('shown')
    shown.mouse()
    add('warm')
    layers.setBelow('warm')
    toggleOverlay()
    expect(calls).toEqual(['host', 'shown'])
    shown.focused = true
    expect(layers.focusedPaneId()).toBe('shown')
  })

  test('leaves a background window behind until the operator returns to it', () => {
    const { calls, win, layers, add } = setup()
    add('a').mouse()
    win.focused = false
    layers.setOverlay(true)
    expect(calls).toEqual([])
    win.focused = true
    win.emit('focus')
    expect(calls).toEqual(['host'])
    win.emit('focus')
    expect(calls).toEqual(['host'])
  })

  test('drops an owed focus change when the overlay closes over the composer', () => {
    const { calls, win, host, add, toggleOverlay } = setup()
    add('a')
    host.mouse()
    win.focused = false
    toggleOverlay()
    win.focused = true
    win.emit('focus')
    expect(calls).toEqual([])
  })
})
