import { describe, expect, test } from 'bun:test'

import { DESKTOP_PREVIEW_CALLBACK_EVENT, createDeepLinkOpener } from '../deep-links.js'

const PAGE = 'http://127.0.0.1:4242/settings/integrations'
const CALLBACK_PATH = '/api/auth/callback/google?code=c&state=s'
const CALLBACK_URL = `atlas://preview-callback${CALLBACK_PATH}`

const navigation = {
  urlOf: () => PAGE,
  navigate: ({ win, path }) => win.calls.push(`navigate ${path}`),
}

const windowOf = ({ pageUrl, loading }) => {
  const calls = []
  const handlers = new Map()
  const win = {
    calls,
    destroyed: false,
    pageUrl,
    finishLoad: () => handlers.get('did-finish-load')?.(),
    isDestroyed: () => win.destroyed,
    loadURL: async (url) => calls.push(`load ${url}`),
  }
  win.webContents = {
    getURL: () => win.pageUrl,
    isLoading: () => loading,
    executeJavaScript: async (script) => calls.push(`run ${script}`),
    once: (name, handler) => handlers.set(name, handler),
  }
  return win
}

const openerFor = (win) =>
  createDeepLinkOpener({
    navigation,
    windowNow: () => win,
    createWindow: async () => undefined,
    reveal: () => undefined,
  })

const eventsOf = (call) => {
  const events = []
  const windowTarget = { dispatchEvent: (event) => events.push(event) }
  const CustomEventFake = class {
    constructor(type, init) {
      this.type = type
      this.detail = init.detail
    }
  }
  const script = call.slice('run '.length)
  new Function('window', 'CustomEvent', script)(windowTarget, CustomEventFake)
  return events
}

describe('a preview callback that arrives while the window loads', () => {
  test('dispatches once with the full callback path after the page loads', () => {
    const win = windowOf({ pageUrl: '', loading: true })
    expect(openerFor(win)(CALLBACK_URL)).toBe(true)
    expect(win.calls).toEqual([])

    win.pageUrl = PAGE
    win.finishLoad()

    expect(win.calls).toHaveLength(1)
    expect(win.calls[0].startsWith('run ')).toBe(true)
    const events = eventsOf(win.calls[0])
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe(DESKTOP_PREVIEW_CALLBACK_EVENT)
    expect(events[0].detail).toBe(CALLBACK_PATH)
  })

  test('names the callback event and path in the script it runs', () => {
    const win = windowOf({ pageUrl: '', loading: true })
    openerFor(win)(CALLBACK_URL)
    win.pageUrl = PAGE
    win.finishLoad()

    expect(win.calls[0]).toContain(JSON.stringify(DESKTOP_PREVIEW_CALLBACK_EVENT))
    expect(win.calls[0]).toContain(JSON.stringify(CALLBACK_PATH))
  })

  test('leaves a destroyed window alone', () => {
    const win = windowOf({ pageUrl: '', loading: true })
    openerFor(win)(CALLBACK_URL)
    win.destroyed = true
    win.pageUrl = PAGE
    win.finishLoad()
    expect(win.calls).toEqual([])
  })
})

describe('an open link that arrives while the window loads', () => {
  test('routes inside the page once it has loaded', () => {
    const win = windowOf({ pageUrl: '', loading: true })
    openerFor(win)('atlas://open/sessions/s')
    expect(win.calls).toEqual([])
    win.pageUrl = PAGE
    win.finishLoad()
    expect(win.calls).toEqual(['navigate /sessions/s'])
  })
})
