import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { resetPreviewBrowsers } from '@/features/threads/data/preview-browser/use-preview-browser'

import { removePaneState, resetPaneStates } from '../pane-state'

type Tab = { id: string; url: string }

const listeners = new Set<(event: unknown) => void>()

const bridge = {
  onPaneEvent: (listener: (event: unknown) => void) => listeners.add(listener),
  offPaneEvent: (listener: (event: unknown) => void) => listeners.delete(listener),
}

const originalFetch = globalThis.fetch

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

const emit = (event: unknown) =>
  act(async () => {
    for (const listener of [...listeners]) listener(event)
  })

const paneState = (args: { id: string; url: string }) => ({
  kind: 'state',
  id: args.id,
  url: args.url,
  title: '',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  history: { entries: [args.url], index: 0 },
  error: null,
  crashed: false,
})

async function mountReports() {
  const { createRoot } = await import('react-dom/client')
  const { PaneReports } = await import('../pane-reports')
  const { usePreviewBrowser } = await import(
    '@/features/threads/data/preview-browser/use-preview-browser'
  )
  const { currentUrlOf } = await import('@/features/threads/data/preview-browser/browser-model')

  let seen: Tab[] = []
  function Probe() {
    const { state } = usePreviewBrowser('s7')
    seen = state.tabs.map((tab) => ({ id: tab.id, url: currentUrlOf(tab) }))
    return null
  }

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <>
        <PaneReports />
        <Probe />
      </>,
    ),
  )
  await settle()
  return { root, tabs: () => seen }
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Reflect.set(window, 'atlasDesktop', bridge)
  globalThis.fetch = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch
})

beforeEach(() => {
  window.localStorage.clear()
  resetPreviewBrowsers()
  resetPaneStates()
  listeners.clear()
})

afterEach(() => {
  listeners.clear()
})

afterAll(async () => {
  globalThis.fetch = originalFetch
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('a popup the built-in browser opens', () => {
  it('stores it under the tab id the pane target names, never the qualified pane id', async () => {
    const { root, tabs } = await mountReports()
    await emit({
      kind: 'popup',
      id: 'pane:s7:tab-5f0f',
      openerId: 'pane:s7:tab-1',
      url: 'https://example.com/popup',
    })
    await settle()

    expect(tabs().map((tab) => tab.id)).toContain('tab-5f0f')
    expect(tabs().find((tab) => tab.id === 'tab-5f0f')?.url).toBe('https://example.com/popup')
    expect(tabs().every((tab) => !tab.id.startsWith('pane:'))).toBe(true)

    await emit(paneState({ id: 'pane:s7:tab-5f0f', url: 'https://example.com/next' }))
    await settle()
    expect(tabs().find((tab) => tab.id === 'tab-5f0f')?.url).toBe('https://example.com/next')

    await act(async () => root.unmount())
    removePaneState('pane:s7:tab-5f0f')
  })
})
