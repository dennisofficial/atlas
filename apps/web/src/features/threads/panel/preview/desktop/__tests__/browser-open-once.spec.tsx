import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { isolatedBridge } from '@/features/desktop/__tests__/isolated-bridge.fixture'
import { currentUrlOf, NEW_TAB_URL } from '@/features/threads/data/preview-browser/browser-model'
import {
  resetPreviewBrowsers,
  updatePreviewBrowser,
} from '@/features/threads/data/preview-browser/use-preview-browser'

import { useBrowserOpenRequest } from '../use-browser-open'
import { useBrowserOpenAnswers } from '../use-browser-open-answers'

const URL_A = 'https://example.com/a'

const originalFetch = globalThis.fetch

let answered: unknown[] = []
let shell = isolatedBridge(['BrowserOpen'])

const noop = () => undefined

function SessionOnScreen({ sessionId }: { sessionId: string }) {
  useBrowserOpenRequest({ sessionId, openTab: noop })
  return null
}

function App({ sessionId }: { sessionId: string }) {
  useBrowserOpenAnswers({ sessionId })
  return <SessionOnScreen key={sessionId} sessionId={sessionId} />
}

async function visit(sessionIds: readonly string[]) {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  for (const sessionId of sessionIds)
    await act(async () => root.render(<App sessionId={sessionId} />))
  return root
}

const requestOpen = (sessionId: string) =>
  act(async () => {
    shell.emit('BrowserOpen', { requestId: 'open-1', sessionId, url: URL_A, sentAt: Date.now() })
  })

const urlsOf = (sessionId: string): string[] =>
  updatePreviewBrowser({ threadId: sessionId, change: ({ state }) => state }).tabs.map(currentUrlOf)

const setVisibility = (state: DocumentVisibilityState) =>
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch
})

beforeEach(() => {
  window.localStorage.clear()
  resetPreviewBrowsers()
  answered = []
  shell = isolatedBridge(['BrowserOpen'])
  Reflect.set(window, 'atlasDesktop', {
    ...shell.bridge,
    browserOpened: (answer: unknown) => {
      answered.push(answer)
      return Promise.resolve(true)
    },
  })
})

afterEach(() => {
  Reflect.deleteProperty(document, 'visibilityState')
})

afterAll(async () => {
  globalThis.fetch = originalFetch
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('one open request in the Mac app', () => {
  it('opens one tab after the operator went back and forth between sessions', async () => {
    const root = await visit(['a', 'b', 'a', 'b'])

    await requestOpen('b')

    expect(urlsOf('b')).toEqual([URL_A])
    expect(answered).toEqual([{ requestId: 'open-1', tabId: 'tab-1' }])
    await act(async () => root.unmount())
  })

  it('leaves the tab to the app when the session was left', async () => {
    const root = await visit(['a', 'b'])

    await requestOpen('a')

    expect(urlsOf('a')).toEqual([NEW_TAB_URL])
    expect(answered).toEqual([{ requestId: 'open-1', problem: 'not-on-screen' }])
    await act(async () => root.unmount())
  })

  it('leaves the tab to the app when the window is hidden, because a hidden pane never lays out', async () => {
    const root = await visit(['a'])
    setVisibility('hidden')

    await requestOpen('a')

    expect(urlsOf('a')).toEqual([NEW_TAB_URL])
    expect(answered).toEqual([{ requestId: 'open-1', problem: 'not-on-screen' }])
    await act(async () => root.unmount())
  })
})
