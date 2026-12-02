import { describe, expect, test } from 'bun:test'
import { EventEmitter } from 'node:events'

import { createDesktopControls } from '../desktop-controls.js'
import { QUIT_REQUEST } from '../quit-gate.js'

const fakeWindow = () => {
  const sent = []
  const handlers = new Map()
  const win = {
    destroyed: false,
    sent,
    handlers,
    isDestroyed: () => win.destroyed,
    on: (name, handler) => handlers.set(name, handler),
    webContents: {
      send: (channel, payload) => sent.push([channel, payload]),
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

const harness = (signals) => {
  const win = fakeWindow()
  const quits = []
  const cleanups = []
  const ipcMain = fakeIpcMain()
  const app = { handlers: new Map(), quit: () => quits.push('quit') }
  app.on = (name, handler) => app.handlers.set(name, handler)
  const controls = createDesktopControls({
    app,
    ipcMain,
    Menu: { buildFromTemplate: (template) => template, setApplicationMenu: () => undefined },
    windowNow: () => win,
    windowOf: (contents) => (contents === win.webContents ? win : undefined),
    ...(signals === undefined ? {} : { signals }),
    cleanup: () => cleanups.push('cleanup'),
  })
  controls.start()
  controls.attachWindow({ win, layers: { focusedPaneId: () => 'pane:thread-1:tab-1' } })
  return { win, app, ipcMain, controls, quits, cleanups }
}

describe('createDesktopControls termination', () => {
  test('quits on SIGTERM without asking the renderer', () => {
    const signals = new EventEmitter()
    const { win, quits } = harness(signals)
    signals.emit('SIGTERM')
    expect(quits).toEqual(['quit'])
    expect(win.sent).toEqual([])
  })

  test('quits on SIGINT without asking the renderer', () => {
    const signals = new EventEmitter()
    const { win, quits } = harness(signals)
    signals.emit('SIGINT')
    expect(quits).toEqual(['quit'])
    expect(win.sent).toEqual([])
  })

  test('lets the termination through the quit gate and cleans up once across repeats', () => {
    const signals = new EventEmitter()
    const { win, app, quits, cleanups } = harness(signals)
    signals.emit('SIGTERM')
    const before = { prevented: 0, preventDefault: () => (before.prevented += 1) }
    app.handlers.get('before-quit')(before)
    expect(before.prevented).toBe(0)
    expect(cleanups).toEqual(['cleanup'])
    signals.emit('SIGINT')
    signals.emit('SIGTERM')
    expect(quits).toEqual(['quit'])
    expect(cleanups).toEqual(['cleanup'])
    expect(win.sent).toEqual([])
  })

  test('allows the window to close after a signal termination', () => {
    const signals = new EventEmitter()
    const { win } = harness(signals)
    signals.emit('SIGTERM')
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    win.handlers.get('close')(event)
    expect(event.prevented).toBe(0)
  })

  test('adds no process signal handlers without the signals port', () => {
    const term = process.listenerCount('SIGTERM')
    const interrupt = process.listenerCount('SIGINT')
    harness()
    expect(process.listenerCount('SIGTERM')).toBe(term)
    expect(process.listenerCount('SIGINT')).toBe(interrupt)
  })

  test('keeps the ordinary quit confirmation when nothing was signalled', () => {
    const { win, app, quits, cleanups } = harness(new EventEmitter())
    const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
    app.handlers.get('before-quit')(event)
    expect(event.prevented).toBe(1)
    expect(win.sent).toEqual([[QUIT_REQUEST, { requestId: 1 }]])
    expect(quits).toEqual([])
    expect(cleanups).toEqual([])
  })
})
