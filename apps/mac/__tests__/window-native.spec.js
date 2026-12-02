import { describe, expect, test } from 'bun:test'

import { FakeWebContentsView, poppedUp, views } from './electron-mock.js'

const { createAppWindow, hostOf, windowOf } = await import('../app-window.js')
const { BROWSER_PROFILE_PARTITION, createBrowserRuntime, paneWebPreferences } = await import(
  '../browser-runtime.js'
)

const RECT = { x: 0, y: 0, width: 640, height: 480 }
const OPENER = 'pane:s1:tab-1'
const layers = () => ({
  addCover: () => undefined,
  removeCover: () => undefined,
  setOverlay: () => undefined,
  destroy: () => undefined,
})

const openWindow = () => {
  const win = createAppWindow({
    width: 1280,
    height: 820,
    webPreferences: { preload: 'preload.cjs' },
  })
  return { win, host: hostOf(win) }
}

const runtimeWith = ({ windows = [] } = {}) => {
  const runtime = createBrowserRuntime({
    windowNow: () => windows.find((win) => !win.isDestroyed()) ?? windows[0],
    windowOf: () => undefined,
    reveal: () => undefined,
  })
  runtime.panes.attach({ win: { isDestroyed: () => false }, layers: layers() })
  runtime.panes.apply({ kind: 'show', id: OPENER, url: 'https://example.com/a', rect: RECT })
  return runtime
}

const opener = () => views.at(-1)

describe('createAppWindow', () => {
  test('closes the host renderer it owns when the window closes', () => {
    const { win, host } = openWindow()
    win.emit('closed')
    expect(host.closes).toBe(1)
    expect(windowOf(host.webContents)).toBeUndefined()
    expect(hostOf(win)).toBeUndefined()
  })

  test('leaves the browser pages alive when the host renderer goes', () => {
    const { win } = openWindow()
    const page = new FakeWebContentsView({})
    win.emit('closed')
    expect(page.closes).toBe(0)
    expect(page.destroyed).toBe(false)
  })

  test('closes a host once per window however often the window is opened and closed', () => {
    const windows = Array.from({ length: 3 }, () => openWindow())
    for (const { win } of windows) {
      win.emit('closed')
      win.emit('closed')
    }
    expect(windows.map(({ host }) => host.closes)).toEqual([1, 1, 1])
    expect(windows.map(({ win }) => hostOf(win))).toEqual([undefined, undefined, undefined])
  })

  test('does not close a host renderer that is already gone', () => {
    const { win, host } = openWindow()
    host.destroyed = true
    win.emit('closed')
    expect(host.closes).toBe(0)
  })
})

describe('createBrowserRuntime popups', () => {
  test('keeps the shared profile and refuses the node integration a page asks for', () => {
    runtimeWith()
    const opened = opener().openHandler({
      url: 'https://example.com/b',
      frameName: '',
      features: '',
    })
    expect(opened.action).toBe('allow')
    const created = opened.createWindow({
      webPreferences: { nodeIntegration: true, sandbox: false, partition: 'persist:other' },
    })
    const popup = views.at(-1)
    expect(popup.options.webPreferences).toEqual({
      partition: BROWSER_PROFILE_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      focusOnNavigation: false,
      preload: undefined,
    })
    expect(created).toBe(popup.webContents)
    expect(popup.loads).toEqual([])
  })

  test('keeps an ordinary preference the page asked for', () => {
    runtimeWith()
    opener()
      .openHandler({ url: 'https://example.com/b', frameName: '', features: '' })
      .createWindow({ webPreferences: { javascript: false } })
    expect(views.at(-1).options.webPreferences.javascript).toBe(false)
  })

  test('refuses the navigation focus a page asks for', () => {
    expect(
      paneWebPreferences({ options: { webPreferences: { focusOnNavigation: true } } }),
    ).toMatchObject({ focusOnNavigation: false })
    runtimeWith()
    opener()
      .openHandler({ url: 'https://example.com/b', frameName: '', features: '' })
      .createWindow({ webPreferences: { focusOnNavigation: true } })
    expect(views.at(-1).options.webPreferences.focusOnNavigation).toBe(false)
  })
})

describe('createBrowserRuntime context menu', () => {
  const right = (view) => {
    view.handlers['context-menu']({}, { isEditable: false, selectionText: 'hello' })
  }

  test('pops the browser menu on the window that presents the page now', () => {
    const first = { isDestroyed: () => true }
    const second = { isDestroyed: () => false }
    runtimeWith({ windows: [first, second] })
    poppedUp.length = 0
    right(opener())
    expect(poppedUp).toEqual([{ window: second }])
  })

  test('pops the menu without a window when no host window is left', () => {
    runtimeWith({ windows: [] })
    poppedUp.length = 0
    right(opener())
    expect(poppedUp).toEqual([{}])
  })
})
