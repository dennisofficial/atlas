import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { resetPreviewBrowsers } from '@/features/threads/data/preview-browser/use-preview-browser'
import { resetFaviconCache } from '@/features/threads/panel/preview/desktop/favicon-cache'
import { resetPaneAvailability } from '@/features/threads/panel/preview/desktop/pane-client'
import { resetPaneStates } from '@/features/threads/panel/preview/desktop/pane-state'

type Request = { id?: string; kind: string }

const sent: Request[] = []
const panePosts: Request[] = []
const eventListeners = new Set<(event: unknown) => void>()
const originalFetch = globalThis.fetch

const URL_A = 'https://example.com/legacy'

const bridge = {
  sendPaneCommand: async (request: Request) => {
    sent.push(request)
    return true
  },
  onPaneEvent: (listener: (event: unknown) => void) => eventListeners.add(listener),
}

const releasedBridge = {
  onPaneNavigated: () => undefined,
  onPaneTitled: () => undefined,
}

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 20)))

const emit = (event: unknown) =>
  act(async () => {
    for (const listener of [...eventListeners]) listener(event)
  })

const nativeState = (overrides: Record<string, unknown> = {}) => {
  const url = typeof overrides.url === 'string' ? overrides.url : 'atlas://new-tab'
  return {
    kind: 'state',
    id: 'pane:s1:tab-1',
    url,
    title: '',
    loading: false,
    canGoBack: false,
    canGoForward: false,
    history: { entries: [url], index: 0 },
    error: null,
    crashed: false,
    ...overrides,
  }
}

const buttonNamed = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll('button')].find((held) =>
    (held.getAttribute('aria-label') ?? '').startsWith(label),
  ) as HTMLButtonElement | undefined

const buttonSaying = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll('button')].find((held) => (held.textContent ?? '').includes(text))

async function showPage(url: string) {
  const { updatePreviewBrowser } = await import(
    '@/features/threads/data/preview-browser/use-preview-browser'
  )
  const { navigated, updateTab } = await import(
    '@/features/threads/data/preview-browser/browser-model'
  )
  await act(async () => {
    updatePreviewBrowser({
      threadId: 's1',
      change: ({ state }) =>
        state.activeId === undefined
          ? state
          : updateTab({
              state,
              id: state.activeId,
              change: (tab) => navigated({ tab, url }),
            }),
    })
  })
  await settle()
}

async function mountBrowser() {
  const { createRoot } = await import('react-dom/client')
  const { BrowserTab } = await import('../browser-tab')
  const { PaneReports } = await import('@/features/threads/panel/preview/desktop/pane-reports')

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <>
        <PaneReports />
        <BrowserTab sessionId="s1" ports={[]} loaded />
      </>,
    ),
  )
  await settle()
  const click = async (label: string) => {
    const button = buttonNamed(host, label)
    if (button === undefined) throw new Error(`no button ${label}`)
    await act(async () => button.click())
    await settle()
  }
  return { host, root, click }
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Reflect.set(window, 'atlasDesktop', bridge)
  globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === '/desktop/pane') {
      panePosts.push(JSON.parse(String(init?.body)) as Request)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
    return new Response('{}', { status: 404 })
  }) as unknown as typeof fetch
})

afterEach(() => {
  sent.length = 0
  panePosts.length = 0
  eventListeners.clear()
  window.localStorage.clear()
  resetPreviewBrowsers()
  resetPaneStates()
  resetFaviconCache()
  resetPaneAvailability()
  Reflect.set(window, 'atlasDesktop', { ...bridge })
})

afterAll(async () => {
  Reflect.deleteProperty(window, 'atlasDesktop')
  globalThis.fetch = originalFetch
  await unregisterDom()
})

describe('the browser controls against a native shell', () => {
  it('sends reload, stop and close as native commands', async () => {
    const { click, host, root } = await mountBrowser()
    if (host.querySelector('[role="tab"]') === null) await click('New tab')
    await showPage(URL_A)
    await emit(nativeState({ url: URL_A }))
    await click('Reload')
    await emit(nativeState({ url: URL_A, loading: true }))
    await click('Stop loading')
    await click('Close ')

    expect(sent).toContainEqual({ kind: 'reload', id: 'pane:s1:tab-1', byOperator: true })
    expect(sent).toContainEqual({ kind: 'stop', id: 'pane:s1:tab-1', byOperator: true })
    expect(sent).toContainEqual({ kind: 'close', id: 'pane:s1:tab-1' })
    await act(async () => root.unmount())
  })

  it('shows the favicon the page reports and keeps it once the native page is gone', async () => {
    const favicon = 'data:image/png;base64,AAAA'
    const { click, host, root } = await mountBrowser()
    if (host.querySelector('[role="tab"]') === null) await click('New tab')
    await showPage(URL_A)
    await emit(nativeState({ url: URL_A }))
    expect(host.querySelector('[role="tab"] img')).toBeNull()
    await emit(nativeState({ url: URL_A, favicon }))
    expect(host.querySelector('[role="tab"] img')?.getAttribute('src')).toBe(favicon)
    await emit(nativeState({ url: URL_A, favicon: null }))
    expect(host.querySelector('[role="tab"] img')?.getAttribute('src')).toBe(favicon)
    await act(async () => root.unmount())
  })

  it('settles loading when Stop leaves a pending destination uncommitted', async () => {
    const { click, host, root } = await mountBrowser()
    if (host.querySelector('[role="tab"]') === null) await click('New tab')
    await showPage('https://example.com/requested')
    await emit(nativeState({ url: URL_A, loading: true, history: { entries: [], index: 0 } }))
    expect(buttonNamed(host, 'Stop loading')).toBeDefined()
    await click('Stop loading')
    await emit(nativeState({ url: URL_A, loading: false, history: { entries: [], index: 0 } }))
    expect(buttonNamed(host, 'Stop loading')).toBeUndefined()
    expect(buttonNamed(host, 'Reload')?.disabled).toBe(false)
    expect(host.querySelector('[role="progressbar"]')).toBeNull()
    await act(async () => root.unmount())
  })

  it('shows no loading or reload before the tab has a destination', async () => {
    const { click, host, root } = await mountBrowser()
    if (host.querySelector('[role="tab"]') === null) await click('New tab')

    expect(host.querySelector('[role="progressbar"]')).toBeNull()
    expect(buttonNamed(host, 'Stop loading')).toBeUndefined()
    expect(buttonNamed(host, 'Reload')?.disabled).toBe(true)

    await act(async () => root.unmount())
  })

  it('says the tabs are saved here but could not sync, and offers a retry', async () => {
    const { host, root } = await mountBrowser()
    expect(host.textContent).toContain('Tabs are saved on this device, but could not sync')
    expect(buttonSaying(host, 'Retry')).toBeDefined()

    const { updatePreviewBrowser } = await import(
      '@/features/threads/data/preview-browser/use-preview-browser'
    )
    const { closeTab } = await import('@/features/threads/data/preview-browser/browser-model')
    await act(async () => {
      updatePreviewBrowser({
        threadId: 's1',
        change: ({ state }) =>
          state.activeId === undefined ? state : closeTab({ state, id: state.activeId }),
      })
    })
    await settle()
    expect(host.textContent).toContain('No tabs open')
    expect(host.textContent).toContain('Tabs are saved on this device, but could not sync')

    await act(async () => root.unmount())
  })

  it('keeps a released shell usable when it reports no native state', async () => {
    Reflect.set(window, 'atlasDesktop', releasedBridge)
    const { click, host, root } = await mountBrowser()
    if (host.querySelector('[role="tab"]') === null) await click('New tab')

    expect(host.querySelector('[role="progressbar"]')).toBeNull()
    expect(buttonNamed(host, 'Stop loading')).toBeUndefined()
    expect(buttonNamed(host, 'Reload')?.disabled).toBe(true)

    await showPage(URL_A)
    expect(host.querySelector('[role="progressbar"]')).toBeNull()
    expect(buttonNamed(host, 'Stop loading')).toBeUndefined()
    expect(buttonNamed(host, 'Reload')?.disabled).toBe(false)

    panePosts.length = 0
    await click('Reload')
    expect(panePosts.map((command) => command.kind)).toContain('reload')

    await act(async () => root.unmount())
  })
})
