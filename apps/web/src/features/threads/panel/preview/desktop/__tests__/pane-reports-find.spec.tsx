import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { resetPreviewBrowsers } from '@/features/threads/data/preview-browser/use-preview-browser'

import { parsePaneEvent } from '../pane-events'
import { paneStateOf, resetPaneStates } from '../pane-state'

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
  title: 'Example',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  history: { entries: [args.url], index: 0 },
  error: null,
  crashed: false,
})

const findResult = (args: { id: string; text: string; matches: number }) => ({
  kind: 'find-result',
  id: args.id,
  text: args.text,
  activeMatchOrdinal: args.matches === 0 ? 0 : 1,
  matches: args.matches,
  finalUpdate: true,
})

async function mountReports() {
  const { createRoot } = await import('react-dom/client')
  const { PaneReports } = await import('../pane-reports')
  const { usePreviewBrowser } = await import(
    '@/features/threads/data/preview-browser/use-preview-browser'
  )
  let tabs: { id: string; url: string }[] = []
  function Probe() {
    const { state } = usePreviewBrowser('s7')
    tabs = state.tabs.map((tab) => ({ id: tab.id, url: tab.history[tab.index] ?? '' }))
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
  return { root, tabs: () => tabs }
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

afterAll(async () => {
  globalThis.fetch = originalFetch
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('a find result from the built-in browser', () => {
  it('leaves the pane state and the tab model in place', async () => {
    const { root, tabs } = await mountReports()
    await emit(paneState({ id: 'pane:s7:tab-1', url: 'https://example.com/page' }))
    await settle()
    expect(paneStateOf('pane:s7:tab-1')?.url).toBe('https://example.com/page')
    expect(tabs()).toEqual([{ id: 'tab-1', url: 'https://example.com/page' }])

    await emit(findResult({ id: 'pane:s7:tab-1', text: 'atlas', matches: 3 }))
    await settle()

    expect(paneStateOf('pane:s7:tab-1')?.url).toBe('https://example.com/page')
    expect(tabs()).toEqual([{ id: 'tab-1', url: 'https://example.com/page' }])
    await act(async () => root.unmount())
  })

  it('parses a valid result and refuses a malformed one', () => {
    expect(parsePaneEvent(findResult({ id: 'pane:s7:tab-1', text: 'atlas', matches: 2 }))).toEqual({
      kind: 'find-result',
      id: 'pane:s7:tab-1',
      text: 'atlas',
      activeMatchOrdinal: 1,
      matches: 2,
      finalUpdate: true,
    })
    expect(
      parsePaneEvent({
        ...findResult({ id: 'pane:s7:tab-1', text: 'atlas', matches: 2 }),
        matches: -1,
      }),
    ).toBeNull()
  })
})
