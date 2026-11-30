import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'

import { browserReturns } from '@dltech/atlas-client/browser-return'

import {
  RETURN_WINDOW_FEATURES,
  openBrowserReturn,
  openBrowserReturnAsync,
} from '../open-browser-return'

const API = 'https://api.byatlas.io/return/start'
const START_URL = `${API}/st_1`
const focused: string[] = []
const DESKTOP_HOST = { atlasDesktop: { vibrancy: true, focusWindow: () => focused.push('focus') } }
const WEB_HOST = {}

type Opened = { href: string; windowName: string; features: string }

let opened: Opened[] = []
let calls: string[] = []
let statuses: unknown[] = []
let startStatus = 200
const realFetch = globalThis.fetch

beforeAll(() => {
  registerDom()
  window.open = ((href: string, windowName: string, features: string) => {
    opened.push({ href, windowName, features })
    return null
  }) as typeof window.open
})

afterAll(async () => {
  await unregisterDom()
})

beforeEach(() => {
  globalThis.fetch = mock(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`
    calls.push(key)
    if (key === 'POST /desktop/browser-return/start')
      return startStatus === 200
        ? Response.json({ state: String(init?.body).match(/start\/([^"?]+)/)?.[1] })
        : new Response('nope', { status: startStatus })
    if (key.startsWith('GET /desktop/browser-return/status'))
      return Response.json(statuses.shift() ?? { pending: true })
    return new Response('nope', { status: 404 })
  }) as unknown as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
  opened = []
  calls = []
  statuses = []
  focused.length = 0
  startStatus = 200
})

describe('openBrowserReturn', () => {
  it('opens the web start link in a window named after the state', () => {
    openBrowserReturn({ url: START_URL, host: WEB_HOST })

    expect(opened).toEqual([
      {
        href: `${START_URL}?surface=web`,
        windowName: 'atlas-return-st_1',
        features: RETURN_WINDOW_FEATURES,
      },
    ])
  })

  it('does not touch the Mac host in a browser', () => {
    openBrowserReturn({ url: START_URL, host: WEB_HOST })

    expect(calls).toEqual([])
  })

  it('hands the start link to the Mac host instead of opening a window', async () => {
    statuses = [{ pending: true }, { pending: false, outcome: { result: 'connected' } }]

    await openBrowserReturnAsync({ url: START_URL, host: DESKTOP_HOST, pollMs: 1 })

    expect(opened).toEqual([])
    expect(calls[0]).toBe('POST /desktop/browser-return/start')
    expect(calls.slice(1)).toEqual(Array(2).fill('GET /desktop/browser-return/status?state=st_1'))
  })

  it('remembers the outcome and brings the window to the front', async () => {
    statuses = [{ pending: false, outcome: { result: 'failed', reason: 'denied' } }]

    await openBrowserReturnAsync({ url: `${API}/st_failed`, host: DESKTOP_HOST, pollMs: 1 })

    expect(browserReturns.read('st_failed')).toEqual({ result: 'failed', reason: 'denied' })
    expect(focused).toEqual(['focus'])
  })

  it('leaves the window alone when the host ends without an outcome', async () => {
    statuses = [{ pending: false }]

    await openBrowserReturnAsync({ url: `${API}/st_ended`, host: DESKTOP_HOST, pollMs: 1 })

    expect(browserReturns.read('st_ended')).toBeUndefined()
    expect(focused).toEqual([])
    expect(opened).toEqual([])
  })

  it('falls back to the system browser as the desktop surface on an older Mac build', async () => {
    startStatus = 404

    await openBrowserReturnAsync({ url: START_URL, host: DESKTOP_HOST, pollMs: 1 })

    expect(opened).toEqual([
      {
        href: `${START_URL}?surface=desktop`,
        windowName: 'atlas-return-st_1',
        features: RETURN_WINDOW_FEATURES,
      },
    ])
    expect(calls).toEqual(['POST /desktop/browser-return/start'])
  })

  it('falls back when the host cannot open the browser', async () => {
    startStatus = 502

    await openBrowserReturnAsync({ url: START_URL, host: DESKTOP_HOST, pollMs: 1 })

    expect(opened[0]?.href).toBe(`${START_URL}?surface=desktop`)
  })

  it('opens the window without access to this page', () => {
    openBrowserReturn({ url: START_URL, host: WEB_HOST })

    expect(opened[0]?.features).toBe('noopener,noreferrer')
  })
})
