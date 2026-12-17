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

describe('a tab the app opened in the background', () => {
  it('is adopted into the session its pane id names', async () => {
    const { root, tabs } = await mountReports()
    await emit({ kind: 'opened', id: 'pane:s7:tab-4a1b', url: 'https://example.com/opened' })
    await settle()

    expect(tabs().find((tab) => tab.id === 'tab-4a1b')?.url).toBe('https://example.com/opened')
    expect(tabs().every((tab) => !tab.id.startsWith('pane:'))).toBe(true)

    await act(async () => root.unmount())
    removePaneState('pane:s7:tab-4a1b')
  })

  it('leaves a tab it already holds alone', async () => {
    const { root, tabs } = await mountReports()
    await emit({ kind: 'opened', id: 'pane:s7:tab-4a1b', url: 'https://example.com/opened' })
    await emit({ kind: 'opened', id: 'pane:s7:tab-4a1b', url: 'https://example.com/other' })
    await settle()

    expect(tabs().filter((tab) => tab.id === 'tab-4a1b')).toEqual([
      { id: 'tab-4a1b', url: 'https://example.com/opened' },
    ])

    await act(async () => root.unmount())
    removePaneState('pane:s7:tab-4a1b')
  })
})
