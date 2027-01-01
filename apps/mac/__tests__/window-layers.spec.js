import { describe, expect, test } from 'bun:test'

import { asAgentPointer } from '../browser-agent-input.js'
import { createWindowLayers } from '../window-layers.js'
import { FakeView, fakeWindow } from './window-layer-fixture.js'

const expectStack = (content, views) =>
  expect(content.children.map((view) => views.indexOf(view))).toEqual(views.map((_, at) => at))

const focused = () => {
  const calls = []
  return { calls, webContents: { focus: () => calls.push('focus') } }
}

const setup = () => {
  const { win, content } = fakeWindow()
  const hostFocus = focused()
  const host = new FakeView(hostFocus.webContents)
  content.addChildView(host)
  const hostContents = { setBackgroundColor: () => undefined }
  Object.defineProperty(hostContents, 'focus', { value: () => hostFocus.calls.push('host') })
  host.webContents = hostContents
  const layers = createWindowLayers({ win, View: FakeView })
  return { win, content, host, layers, hostFocus }
}

describe('createWindowLayers', () => {
  test('refuses a BrowserWindow whose host web contents is not a content view child', () => {
    const { win } = fakeWindow()
    expect(() => createWindowLayers({ win, View: FakeView })).toThrow(/BaseWindow/)
  })

  test('sizes and paints the React host before any browser tab exists', () => {
    const { host, hostFocus, layers } = setup()
    expect(host.bounds).toEqual({ x: 0, y: 0, width: 1280, height: 820 })
    expect(host.background).toEqual(['#252525'])
    expect(hostFocus.calls).toEqual([])
    expect(layers.size()).toBe(0)
  })

  test('keeps a warmed cover below the host until it is shown, and hides it under an overlay', () => {
    const { content, host, layers } = setup()
    const cover = new FakeView()
    layers.addCover({ id: 'pane:warm', view: cover })
    layers.setBelow('pane:warm')
    expectStack(content, [cover, host])
    expect(layers.focusedPaneId()).toBeUndefined()

    layers.setOverlay(true)
    expect(cover.visible).toBe(false)
    layers.setOverlay(false)
    expect(cover.visible).toBe(true)
    expectStack(content, [cover, host])

    layers.setActive('pane:warm')
    expectStack(content, [host, cover])
  })

  test('raises each cover without overwriting the measured pane bounds', () => {
    const { win, content, host, layers } = setup()
    const cover = new FakeView()
    const paneBounds = { x: 512, y: 64, width: 704, height: 700 }
    cover.setBounds(paneBounds)
    layers.addCover({ id: 'pane:1', view: cover })
    expectStack(content, [host, cover])
    expect(cover.bounds).toEqual(paneBounds)
    expect(host.bounds).toEqual({ x: 0, y: 0, width: 1280, height: 820 })
    expect(win.listenerCount()).toBeGreaterThan(0)
  })

  test('puts the transparent host above every cover while an overlay is open', () => {
    const { content, host, layers, hostFocus } = setup()
    const first = new FakeView()
    const second = new FakeView()
    layers.addCover({ id: 'pane:1', view: first })
    layers.addCover({ id: 'pane:2', view: second })
    layers.setOverlay(true)
    expectStack(content, [first, second, host])
    expect(host.background).toEqual(['#252525', '#00000000'])
    expect(hostFocus.calls).toEqual(['host'])
    expect(layers.hasOverlay()).toBe(true)
  })

  test('returns the covers above the host and repaints it when the overlay closes', () => {
    const { content, host, layers } = setup()
    const coverFocus = focused()
    const cover = new FakeView(coverFocus.webContents)
    layers.addCover({ id: 'pane:1', view: cover })
    layers.setOverlay(true)
    layers.setOverlay(false)
    expectStack(content, [host, cover])
    expect(host.background).toEqual(['#252525', '#00000000', '#252525'])
    expect(coverFocus.calls).toEqual(['focus'])
  })

  test('keeps an open overlay above a cover that arrives while it is open', () => {
    const { content, host, layers } = setup()
    const early = new FakeView()
    const late = new FakeView()
    layers.addCover({ id: 'pane:1', view: early })
    layers.setOverlay(true)
    layers.addCover({ id: 'pane:2', view: late })
    expectStack(content, [early, late, host])
  })

  test('does not repaint or refocus when the overlay state repeats', () => {
    const { host, layers, hostFocus } = setup()
    const cover = new FakeView()
    layers.addCover({ id: 'pane:1', view: cover })
    layers.setOverlay(true)
    layers.setOverlay(true)
    expect(hostFocus.calls).toEqual(['host'])
    expect(host.background).toEqual(['#252525', '#00000000'])
  })

  test('removes a cover from the window and returns focus to the pane below', () => {
    const { content, host, layers } = setup()
    const firstFocus = focused()
    const lastFocus = focused()
    const first = new FakeView(firstFocus.webContents)
    const last = new FakeView(lastFocus.webContents)
    layers.addCover({ id: 'pane:1', view: first })
    layers.addCover({ id: 'pane:2', view: last })
    layers.setOverlay(true)
    layers.setOverlay(false)
    firstFocus.calls.length = 0
    lastFocus.calls.length = 0
    layers.removeCover('pane:2')
    expectStack(content, [host, first])
    expect(lastFocus.calls).toEqual([])
    expect(firstFocus.calls).toEqual(['focus'])
    expect(layers.size()).toBe(1)
  })

  test('places views from the content origin when the window sits elsewhere on screen', () => {
    const { win, content } = fakeWindow({ origin: { x: 140, y: 404 } })
    const host = new FakeView()
    content.addChildView(host)
    const layers = createWindowLayers({ win, View: FakeView })
    const cover = new FakeView()
    layers.addCover({ id: 'pane:1', view: cover })
    expect(host.bounds).toEqual({ x: 0, y: 0, width: 1280, height: 820 })
    expect(cover.bounds).toBeUndefined()
  })

  test('keeps the host fitted on a window resize and inside fullscreen', () => {
    const { win, host, layers } = setup()
    const cover = new FakeView()
    layers.addCover({ id: 'pane:1', view: cover })
    win.size = { width: 1512, height: 900 }
    win.emit('resize')
    win.emit('enter-full-screen')
    expect(host.bounds).toEqual({ x: 0, y: 0, width: 1512, height: 900 })
    expect(cover.bounds).toBeUndefined()
  })

  test('restores focus to the active browser inside a plain cover', () => {
    const { layers } = setup()
    const first = focused()
    const second = focused()
    const firstCover = new FakeView()
    const secondCover = new FakeView()
    delete firstCover.webContents
    delete secondCover.webContents
    layers.addCover({ id: 'pane:1', view: firstCover, contents: first.webContents })
    layers.addCover({ id: 'pane:2', view: secondCover, contents: second.webContents })
    layers.setActive('pane:1')
    layers.setOverlay(true)
    layers.setOverlay(false)
    expect(first.calls).toEqual(['focus'])
    expect(second.calls).toEqual([])
  })

  test('restores the last input owner even when modal autofocus moves focus first', () => {
    const { win, content } = fakeWindow()
    const handlers = new Map()
    const calls = []
    const browser = {
      on: (name, callback) => handlers.set(name, callback),
      off: (name) => handlers.delete(name),
      focus: () => calls.push('browser'),
    }
    const host = new FakeView({
      focus: () => calls.push('host'),
      isFocused: () => true,
    })
    content.addChildView(host)
    const layers = createWindowLayers({ win, View: FakeView })
    layers.addCover({ id: 'pane:1', view: new FakeView(), contents: browser })
    handlers.get('before-mouse-event')({}, { type: 'mouseDown' })
    layers.setOverlay(true)
    layers.setOverlay(false)
    expect(calls).toEqual(['host', 'browser'])
    layers.destroy()
    expect(handlers.size).toBe(0)
  })

  test('tells where the operator clicked or typed, never the agent or a moving pointer', async () => {
    const { win, content } = fakeWindow()
    const handlersOf = () => {
      const handlers = new Map()
      return {
        handlers,
        contents: {
          on: (name, callback) => handlers.set(name, callback),
          off: (name) => handlers.delete(name),
          focus: () => undefined,
        },
      }
    }
    const hostSide = handlersOf()
    const browser = handlersOf()
    content.addChildView(new FakeView(hostSide.contents))
    const seen = []
    const layers = createWindowLayers({
      win,
      View: FakeView,
      onOperatorInput: (input) => seen.push(input),
    })
    layers.addCover({ id: 'pane:s1:tab-1', view: new FakeView(), contents: browser.contents })

    hostSide.handlers.get('before-input-event')({}, { type: 'keyDown', key: 'a' })
    browser.handlers.get('before-mouse-event')({}, { type: 'mouseMove' })
    await asAgentPointer({
      contents: browser.contents,
      send: async () => browser.handlers.get('before-mouse-event')({}, { type: 'mouseDown' }),
    })
    browser.handlers.get('before-mouse-event')({}, { type: 'mouseDown' })

    expect(seen).toEqual([{ paneId: undefined }, { paneId: 'pane:s1:tab-1' }])
    layers.destroy()
  })

  test('keeps browser input through floating layers until a blocking dialog opens', () => {
    const { win, content } = fakeWindow()
    const host = focused()
    content.addChildView(new FakeView(host.webContents))
    const routes = []
    const layers = createWindowLayers({
      win,
      View: FakeView,
      routeInput: ({ regions }) => routes.push(regions),
    })
    const browser = focused()
    browser.webContents.isFocused = () => true
    const cover = new FakeView(browser.webContents)
    layers.addCover({ id: 'a', view: cover })
    const toast = [{ x: 100, y: 200, width: 120, height: 40 }]
    layers.setOverlay(true, [])
    layers.setOverlay(true, toast)
    expect(content.children[0]).toBe(cover)
    expect(layers.focusedPaneId()).toBe('a')
    expect(host.calls).toEqual([])
    expect(browser.calls).toEqual([])
    layers.setOverlay(true)
    expect(host.calls).toEqual(['focus'])
    expect(layers.focusedPaneId()).toBeUndefined()
    layers.setOverlay(true, toast)
    layers.setOverlay(false)
    expect(browser.calls).toEqual(['focus'])
    expect(content.children.at(-1)).toBe(cover)
    expect(routes).toEqual([[], toast, null, toast, null])
  })

  test('drops the raised overlay a new host document cannot own', () => {
    const { win, content } = fakeWindow()
    const contents = focused().webContents
    const hosts = []
    contents.on = (event, handler) => hosts.push({ event, handler })
    contents.off = (event, handler) => {
      const at = hosts.findIndex((held) => held.event === event && held.handler === handler)
      if (at !== -1) hosts.splice(at, 1)
    }
    contents.setBackgroundColor = () => undefined
    const host = new FakeView(contents)
    content.addChildView(host)
    const routes = []
    const layers = createWindowLayers({
      win,
      View: FakeView,
      routeInput: ({ regions }) => routes.push(regions),
    })
    const cover = new FakeView()
    layers.addCover({ id: 'a', view: cover })
    const toast = [{ x: 100, y: 200, width: 120, height: 40 }]
    layers.setOverlay(true, toast)
    expect(layers.hasOverlay()).toBe(true)

    const navigations = hosts.filter((held) => held.event === 'did-navigate')
    expect(navigations).toHaveLength(1)
    navigations[0].handler()

    expect(layers.hasOverlay()).toBe(false)
    expect(routes.at(-1)).toBe(null)
    expect(content.children.at(-1)).toBe(cover)
    expect(host.background.at(-1)).toBe('#252525')
  })

  test('drops every cover, listener and the transparent host on destroy', () => {
    const { win, content, host, layers } = setup()
    const cover = new FakeView()
    layers.addCover({ id: 'pane:1', view: cover })
    layers.setOverlay(true)
    layers.destroy()
    expectStack(content, [host])
    expect(win.listenerCount()).toBe(0)
    expect(host.background).toEqual(['#252525', '#00000000', '#252525'])
    expect(layers.hasOverlay()).toBe(false)
  })
})
