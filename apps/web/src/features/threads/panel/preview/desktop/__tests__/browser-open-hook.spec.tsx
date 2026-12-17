import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { NEW_TAB_URL } from '@/features/threads/data/preview-browser/browser-model'
import { resetPreviewBrowsers } from '@/features/threads/data/preview-browser/use-preview-browser'

import { useBrowserOpenRequest } from '../use-browser-open'

type Tab = { id: string; url: string }

const openListeners = new Set<(raw: unknown) => void>()
const answered: unknown[] = []

const bridge = {
  onBrowserOpen: (listener: (raw: unknown) => void) => openListeners.add(listener),
  offBrowserOpen: (listener: (raw: unknown) => void) => openListeners.delete(listener),
  browserOpened: (answer: unknown) => {
    answered.push(answer)
    return Promise.resolve(true)
  },
}

const originalFetch = globalThis.fetch

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

const emit = (raw: unknown) =>
  act(async () => {
    for (const listener of [...openListeners]) listener(raw)
  })

async function mountRequest(sessionId: string) {
  const { createRoot } = await import('react-dom/client')
  const { usePreviewBrowser } = await import(
    '@/features/threads/data/preview-browser/use-preview-browser'
  )
  const { currentUrlOf } = await import('@/features/threads/data/preview-browser/browser-model')

  const opened = []
  let seen: Tab[] = []

  function Probe() {
    useBrowserOpenRequest({ sessionId, openTab: () => opened.push(sessionId) })
    const { state } = usePreviewBrowser(sessionId)
    seen = state.tabs.map((tab) => ({ id: tab.id, url: currentUrlOf(tab) }))
    return null
  }

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<Probe />))
  await settle()
  return { root, tabs: () => seen, opened: () => opened }
}

const requestWith = (extra: Record<string, unknown> = {}) => ({
  requestId: 'open-1',
  sessionId: 's9',
  url: 'https://example.com/new',
  ...extra,
})

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Reflect.set(window, 'atlasDesktop', bridge)
  globalThis.fetch = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch
})

beforeEach(() => {
  window.localStorage.clear()
  resetPreviewBrowsers()
  openListeners.clear()
  answered.length = 0
})

afterEach(() => {
  openListeners.clear()
})

afterAll(async () => {
  globalThis.fetch = originalFetch
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('an open request for the session on screen', () => {
  it('adds the tab, opens the pane and answers with the tab it activated', async () => {
    const { root, tabs, opened } = await mountRequest('s9')
    await emit(requestWith({ sentAt: Date.now() }))
    await settle()

    expect(tabs().map((tab) => tab.url)).toEqual(['https://example.com/new'])
    expect(opened()).toEqual(['s9'])
    expect(answered).toEqual([{ requestId: 'open-1', tabId: tabs()[0]?.id }])

    await act(async () => root.unmount())
  })

  it('ignores a request the app has already opened in the background', async () => {
    const { root, tabs, opened } = await mountRequest('s9')
    await emit(requestWith({ sentAt: Date.now() - 5000 }))
    await settle()

    expect(tabs().map((tab) => tab.url)).toEqual([NEW_TAB_URL])
    expect(opened()).toEqual([])
    expect(answered).toEqual([])

    await act(async () => root.unmount())
  })
})
