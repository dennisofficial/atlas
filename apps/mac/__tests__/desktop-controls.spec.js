import { describe, expect, test } from 'bun:test'

import {
  CONTROLS_READY,
  createDesktopControls,
  FOCUS_HOST,
  QUIT_ANSWER,
  SHORTCUT,
} from '../desktop-controls.js'

const fakeWindow = () => {
  const sent = []
  const handlers = new Map()
  const win = {
    destroyed: false,
    focused: false,
    sent,
    handlers,
    isDestroyed: () => win.destroyed,
    on: (name, handler) => handlers.set(name, handler),
    webContents: {
      send: (channel, payload) => sent.push([channel, payload]),
      focus: () => (win.focused = true),
    },
  }
  return win
}

const fakeIpcMain = () => {
  const on = new Map()
  const handles = new Map()
  return {
    on: (channel, handler) => on.set(channel, handler),
    handle: (channel, handler) => handles.set(channel, handler),
    onHandlers: on,
    handlers: handles,
  }
}

const harness = ({ focusedPaneId = () => 'pane:thread-1:tab-1', platform = 'darwin' } = {}) => {
  const win = fakeWindow()
  const menu = []
  const quits = []
  const cleanups = []
  const reveals = []
  const ipcMain = fakeIpcMain()
  const app = { handlers: new Map(), quit: () => quits.push('quit') }
  app.on = (name, handler) => app.handlers.set(name, handler)
  const controls = createDesktopControls({
    app,
    ipcMain,
    Menu: {
      buildFromTemplate: (template) => template,
      setApplicationMenu: (template) => menu.push(template),
    },
    platform,
    windowNow: () => win,
    windowOf: (contents) => (contents === win.webContents ? win : undefined),
    reveal: (target) => reveals.push(target),
    cleanup: () => cleanups.push('cleanup'),
  })
  controls.start()
  controls.attachWindow({ win, layers: { focusedPaneId } })
  return { win, menu, quits, cleanups, reveals, ipcMain, app, controls }
}

describe('createDesktopControls', () => {
  test('installs its own menu on start', () => {
    const { menu } = harness()
    expect(menu).toHaveLength(1)
    expect(menu[0].map((section) => section.label)).toEqual([
      'Atlas',
      'File',
      'Edit',
      'View',
      'Window',
    ])
  })

  test('forwards a menu intent to the focused pane of the current window', () => {
    const { win, menu } = harness()
    const file = menu[0].find((section) => section.label === 'File')
    file.submenu.find((item) => item.accelerator === 'CmdOrCtrl+W').click()
    expect(win.sent).toEqual([[SHORTCUT, { action: 'close-tab', paneId: 'pane:thread-1:tab-1' }]])
  })

  test('forwards a menu intent without a pane id when no browser is focused', () => {
    const { win, menu } = harness({ focusedPaneId: () => undefined })
    const view = menu[0].find((section) => section.label === 'View')
    view.submenu.find((item) => item.accelerator === 'CmdOrCtrl+L').click()
    expect(win.sent).toEqual([[SHORTCUT, { action: 'focus-address' }]])
  })

  test('maps a supplemental ctrl tab to the focused pane', () => {
    const { win, controls } = harness()
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    const consumed = controls.handleInput({
      win,
      event,
      input: { type: 'keyDown', key: 'Tab', control: true },
      paneId: 'pane:thread-1:tab-1',
      contents: { isLoading: () => false },
    })
    expect(consumed).toBe(true)
    expect(event.prevented).toBe(1)
    expect(win.sent.at(-1)).toEqual([
      SHORTCUT,
      { action: 'next-tab', paneId: 'pane:thread-1:tab-1' },
    ])
  })

  test('consumes a repeated command close or new tab chord without dispatching it', () => {
    const { win, controls } = harness()
    for (const chord of [
      { key: 'w', meta: true },
      { key: 'W', meta: true },
      { key: 't', meta: true },
    ]) {
      const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
      const consumed = controls.handleInput({
        win,
        event,
        input: { type: 'keyDown', ...chord, isAutoRepeat: true },
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => false },
      })
      expect(consumed).toBe(true)
      expect(event.prevented).toBe(1)
    }
    expect(win.sent).toEqual([])
  })

  test('leaves a repeated mac control editing chord to the page', () => {
    const { win, controls } = harness()
    for (const chord of [
      { key: 'w', control: true },
      { key: 't', control: true },
      { key: 'w', control: true, alt: true },
      { key: 'ArrowLeft', control: true, alt: true },
    ]) {
      const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
      const consumed = controls.handleInput({
        win,
        event,
        input: { type: 'keyDown', ...chord, isAutoRepeat: true },
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => true },
      })
      expect(consumed).toBe(false)
      expect(event.prevented).toBe(0)
    }
    expect(win.sent).toEqual([])
  })

  test('consumes a repeated control chord on linux without dispatching it', () => {
    const { win, controls } = harness({ platform: 'linux' })
    for (const chord of [
      { key: 'w', control: true },
      { key: 't', control: true },
    ]) {
      const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
      const consumed = controls.handleInput({
        win,
        event,
        input: { type: 'keyDown', ...chord, isAutoRepeat: true },
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => false },
      })
      expect(consumed).toBe(true)
      expect(event.prevented).toBe(1)
    }
    expect(win.sent).toEqual([])
  })

  test('leaves the first destructive press and ordinary text unclaimed', () => {
    const { win, controls } = harness()
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    expect(
      controls.handleInput({
        win,
        event,
        input: { type: 'keyDown', key: 'w', meta: true },
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => false },
      }),
    ).toBe(false)
    expect(event.prevented).toBe(0)
    expect(
      controls.handleInput({
        win,
        event,
        input: { type: 'keyUp', key: 'w', meta: true, isAutoRepeat: true },
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => false },
      }),
    ).toBe(false)
    expect(
      controls.handleInput({
        win,
        event,
        input: { type: 'keyDown', key: 'w', isAutoRepeat: true },
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => false },
      }),
    ).toBe(false)
    expect(event.prevented).toBe(0)
    expect(win.sent).toEqual([])
  })

  test('stops a loading page only, and leaves any other escape to the page', () => {
    const { win, controls } = harness()
    const input = { type: 'keyDown', key: 'Escape' }
    const plain = { prevented: 0, preventDefault: () => (plain.prevented += 1) }
    expect(
      controls.handleInput({
        win,
        event: plain,
        input,
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => false },
      }),
    ).toBe(false)
    expect(plain.prevented).toBe(0)
    const loading = { prevented: 0, preventDefault: () => (loading.prevented += 1) }
    expect(
      controls.handleInput({
        win,
        event: loading,
        input,
        paneId: 'pane:thread-1:tab-1',
        contents: { isLoading: () => true },
      }),
    ).toBe(true)
    expect(loading.prevented).toBe(1)
    expect(win.sent.at(-1)).toEqual([SHORTCUT, { action: 'stop', paneId: 'pane:thread-1:tab-1' }])
  })

  test('focuses the host for the trusted sender only', () => {
    const { win, ipcMain } = harness()
    const focusHost = ipcMain.handlers.get(FOCUS_HOST)
    expect(focusHost({ sender: {} })).toBe(false)
    expect(focusHost({ sender: win.webContents })).toBe(true)
    expect(win.focused).toBe(true)
  })

  test('asks the renderer for one confirmation and replays it when controls register', () => {
    const { win, app, ipcMain, quits } = harness()
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    app.handlers.get('before-quit')(event)
    expect(event.prevented).toBe(1)
    expect(win.sent).toEqual([['atlas-desktop:quit-request', { requestId: 1 }]])
    ipcMain.onHandlers.get(CONTROLS_READY)({ sender: win.webContents })
    expect(win.sent).toHaveLength(2)
    expect(win.sent[1]).toEqual(['atlas-desktop:quit-request', { requestId: 1 }])
    expect(quits).toEqual([])
  })

  test('answers a refusal without quitting and ignores a wrong sender', () => {
    const { win, ipcMain, quits } = harness()
    const answer = ipcMain.handlers.get(QUIT_ANSWER)
    expect(answer({ sender: {} }, { requestId: 1, approved: true })).toBe(false)
    expect(answer({ sender: win.webContents }, { requestId: 1, approved: false })).toBe(false)
    expect(quits).toEqual([])
  })

  test('quits once and cleans up once after an approval', () => {
    const { win, app, ipcMain, quits, cleanups } = harness()
    app.handlers.get('before-quit')({ preventDefault: () => undefined })
    const answer = ipcMain.handlers.get(QUIT_ANSWER)
    expect(answer({ sender: win.webContents }, { requestId: 1, approved: true })).toBe(true)
    expect(quits).toEqual(['quit'])
    const second = { prevented: 0, preventDefault: () => (second.prevented += 1) }
    app.handlers.get('before-quit')(second)
    app.handlers.get('before-quit')(second)
    expect(second.prevented).toBe(0)
    expect(cleanups).toEqual(['cleanup'])
  })

  test('hides the window on close until a quit is approved', () => {
    const { win, controls } = harness()
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    win.handlers.get('close')(event)
    expect(event.prevented).toBe(1)
    controls.allowQuit()
    win.handlers.get('close')(event)
    expect(event.prevented).toBe(1)
  })
})
