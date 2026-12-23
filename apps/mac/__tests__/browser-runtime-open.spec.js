import { describe, expect, test } from 'bun:test'

import './electron-mock.js'

const {
  BROWSER_OPEN,
  BROWSER_OPENED,
  BROWSER_OPEN_OFF_SCREEN,
  BROWSER_OPEN_WAIT_MS,
  createBrowserRuntime,
} = await import('../browser-runtime.js')

const handlers = new Map()
const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) }

const windowWith = (sent) => {
  const pageHandlers = {}
  const win = {
    destroyed: false,
    handlers: {},
    pageHandlers,
    webContents: {
      send: (channel, payload) => sent.push([channel, payload]),
      on: (name, handler) => {
        pageHandlers[name] = handler
      },
    },
    isDestroyed() {
      return this.destroyed
    },
    on(name, handler) {
      this.handlers[name] = [...(this.handlers[name] ?? []), handler]
    },
  }
  return win
}

const runtimeWith = () => {
  const sent = []
  const win = windowWith(sent)
  const runtime = createBrowserRuntime({
    windowNow: () => undefined,
    windowOf: (contents) => (contents === win.webContents ? win : undefined),
    reveal: () => undefined,
  })
  runtime.bind(ipcMain)
  return { runtime, win, sent }
}

const answerFrom = ({ win, answer }) =>
  handlers.get(BROWSER_OPENED)({ sender: win.webContents }, answer)

describe('opening a browser tab through the renderer', () => {
  test('asks the presented window and resolves with the tab it opened', async () => {
    const { runtime, win, sent } = runtimeWith()
    runtime.attachWindow(win)

    const pending = runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })
    expect(sent).toHaveLength(1)
    const [channel, request] = sent[0]
    expect(channel).toBe(BROWSER_OPEN)
    expect(request).toMatchObject({ sessionId: 's1', url: 'https://example.com/a' })
    expect(typeof request.sentAt).toBe('number')

    expect(answerFrom({ win, answer: { requestId: request.requestId, tabId: 'tab-3' } })).toBe(true)
    expect(await pending).toEqual({ tabId: 'tab-3' })
  })

  test('carries a problem back instead of a tab', async () => {
    const { runtime, win, sent } = runtimeWith()
    runtime.attachWindow(win)

    const pending = runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })
    const request = sent[0][1]
    answerFrom({
      win,
      answer: { requestId: request.requestId, problem: 'The session is not on screen.' },
    })

    expect(await pending).toEqual({ problem: 'The session is not on screen.' })
  })

  test('refuses an answer from a sender that is not the presented window', async () => {
    const { runtime, win, sent } = runtimeWith()
    runtime.attachWindow(win)
    const pending = runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })
    const request = sent[0][1]

    expect(
      handlers.get(BROWSER_OPENED)({ sender: {} }, { requestId: request.requestId, tabId: 'x' }),
    ).toBe(false)
    answerFrom({ win, answer: { requestId: request.requestId, tabId: 'tab-3' } })
    expect(await pending).toEqual({ tabId: 'tab-3' })
  })

  test('drops an answer that names neither a tab nor a problem', async () => {
    const { runtime, win, sent } = runtimeWith()
    runtime.attachWindow(win)
    const pending = runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })
    const request = sent[0][1]

    expect(answerFrom({ win, answer: { requestId: request.requestId } })).toBe(false)
    expect(answerFrom({ win, answer: { requestId: 'unknown', tabId: 'tab-3' } })).toBe(false)
    answerFrom({ win, answer: { requestId: request.requestId, tabId: 'tab-3' } })
    expect(await pending).toEqual({ tabId: 'tab-3' })
  })

  test('creates the tab in the background when no window is on screen', async () => {
    const { runtime, sent } = runtimeWith()

    const opened = await runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })

    expect(typeof opened.tabId).toBe('string')
    expect(sent).toEqual([])
    const tabs = runtime.panes.tabsOf('s1')
    expect(tabs).toHaveLength(1)
    expect(tabs[0].tabId).toBe(opened.tabId)
    expect(tabs[0].presented).toBe(false)
  })

  test('creates the tab in the background when the renderer says the session is off screen', async () => {
    const { runtime, win, sent } = runtimeWith()
    runtime.attachWindow(win)

    const pending = runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })
    const request = sent[0][1]
    answerFrom({ win, answer: { requestId: request.requestId, problem: BROWSER_OPEN_OFF_SCREEN } })

    const opened = await pending
    expect(typeof opened.tabId).toBe('string')
    expect(runtime.panes.tabsOf('s1').map((tab) => tab.tabId)).toEqual([opened.tabId])
  })

  test('passes another problem through instead of opening a tab', async () => {
    const { runtime, win, sent } = runtimeWith()
    runtime.attachWindow(win)

    const pending = runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })
    const request = sent[0][1]
    answerFrom({ win, answer: { requestId: request.requestId, problem: 'It broke' } })

    expect(await pending).toEqual({ problem: 'It broke' })
    expect(runtime.panes.tabsOf('s1')).toEqual([])
  })

  test('never cancels a call when the window hides or minimizes', () => {
    const { runtime, win } = runtimeWith()

    runtime.attachWindow(win)

    expect(win.handlers.hide).toBeUndefined()
    expect(win.handlers.minimize).toBeUndefined()
    expect(win.handlers.show).toHaveLength(1)
    expect(win.handlers.restore).toHaveLength(1)
  })

  test('stops presenting the shown tab when the window loads a new app page', () => {
    const { runtime, win } = runtimeWith()
    runtime.attachWindow(win)
    runtime.panes.apply({
      kind: 'show',
      id: 'pane:s1:tab-1',
      url: 'https://example.com/a',
      rect: { x: 0, y: 0, width: 640, height: 480 },
    })
    expect(runtime.panes.tabsOf('s1')[0].presented).toBe(true)

    win.pageHandlers['did-navigate']()

    expect(runtime.panes.tabsOf('s1')).toHaveLength(1)
    expect(runtime.panes.tabsOf('s1')[0].presented).toBe(false)
  })

  test('gives up when the renderer never answers', async () => {
    const { runtime, win } = runtimeWith()
    runtime.attachWindow(win)
    const outer = new AbortController()
    const pending = runtime.openTab({
      sessionId: 's1',
      url: 'https://example.com/a',
      signal: outer.signal,
    })
    outer.abort()

    expect(await pending).toEqual({ problem: 'The browser action was cancelled' })
    expect(BROWSER_OPEN_WAIT_MS).toBe(3000)
  })

  test('opens the tab itself when the renderer never answers, and ignores a late answer', async () => {
    const sent = []
    const win = windowWith(sent)
    const runtime = createBrowserRuntime({
      windowNow: () => undefined,
      windowOf: (contents) => (contents === win.webContents ? win : undefined),
      reveal: () => undefined,
      openWaitMs: 5,
    })
    runtime.bind(ipcMain)
    runtime.attachWindow(win)

    const opened = await runtime.openTab({ sessionId: 's1', url: 'https://example.com/a' })

    expect(typeof opened.tabId).toBe('string')
    expect(runtime.panes.tabsOf('s1').map((tab) => tab.tabId)).toEqual([opened.tabId])
    const request = sent[0][1]
    expect(typeof request.sentAt).toBe('number')
    expect(answerFrom({ win, answer: { requestId: request.requestId, tabId: 'tab-9' } })).toBe(
      false,
    )
    expect(runtime.panes.tabsOf('s1').map((tab) => tab.tabId)).toEqual([opened.tabId])
  })
})
