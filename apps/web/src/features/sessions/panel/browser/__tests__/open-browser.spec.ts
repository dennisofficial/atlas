import { beforeEach, describe, expect, it } from 'bun:test'

import { EPreviewStatus, type PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

import {
  activeTabOf,
  type BrowserState,
  currentUrlOf,
} from '@/features/threads/data/preview-browser/browser-model'
import {
  resetPreviewBrowsers,
  updatePreviewBrowser,
} from '@/features/threads/data/preview-browser/use-preview-browser'

import { openBrowserUrl } from '../open-browser'

const SESSION = 'ses_1'
const PREVIEW = 'https://4321-abc.byatlas.dev/'
const ELSEWHERE = 'https://example.com/'
const PORTS: PreviewPort[] = [
  { id: 'service:svc1', port: 4321, label: 'web', url: PREVIEW, status: EPreviewStatus.Live },
]

type Sent = { id?: string; kind: string }

const sent: Sent[] = []
const originalFetch = globalThis.fetch

const tick = () => new Promise<void>((done) => setTimeout(done, 0))

const withNativeBridge = (): void => {
  Reflect.set(globalThis, 'atlasDesktop', {
    onPaneEvent: () => undefined,
    sendPaneCommand: (request: Sent) => {
      sent.push(request)
      return Promise.resolve(true)
    },
  })
}

const dropNativeBridge = (): void => {
  Reflect.deleteProperty(globalThis, 'atlasDesktop')
}

const stateOf = (): BrowserState => {
  let held: BrowserState | undefined
  updatePreviewBrowser({
    threadId: SESSION,
    change: ({ state }) => {
      held = state
      return state
    },
  })
  if (held === undefined) throw new Error('the browser store handed back no state')
  return held
}

describe('openBrowserUrl', () => {
  beforeEach(() => {
    resetPreviewBrowsers()
    sent.length = 0
  })

  it('opens the preview in a tab of its own the first time', () => {
    openBrowserUrl({ sessionId: SESSION, url: PREVIEW, ports: PORTS })
    const state = stateOf()
    expect(state.tabs).toHaveLength(1)
    expect(currentUrlOf(activeTabOf(state)!)).toBe(PREVIEW)
  })

  it('reuses the tab that already shows the preview, and reloads it', () => {
    openBrowserUrl({ sessionId: SESSION, url: PREVIEW, ports: PORTS })
    openBrowserUrl({ sessionId: SESSION, url: ELSEWHERE, ports: PORTS })
    openBrowserUrl({ sessionId: SESSION, url: PREVIEW, ports: PORTS })
    const state = stateOf()
    expect(state.tabs).toHaveLength(2)
    expect(state.activeId).toBe('tab-1')
    expect(state.tabs[0]?.load.seq).toBe(2)
  })

  it('reloads the native page only when it reopens a preview already on screen', async () => {
    withNativeBridge()
    try {
      openBrowserUrl({ sessionId: SESSION, url: PREVIEW, ports: PORTS })
      expect(sent).toEqual([])
      openBrowserUrl({ sessionId: SESSION, url: ELSEWHERE, ports: PORTS })
      expect(sent).toEqual([])
      openBrowserUrl({ sessionId: SESSION, url: PREVIEW, ports: PORTS })
      await tick()
      expect(sent).toEqual([{ kind: 'reload', id: 'pane:ses_1:tab-1' }])
      expect(stateOf().tabs[0]?.load.seq).toBe(2)
    } finally {
      dropNativeBridge()
    }
  })

  it('sends nothing on the web without the native bridge', async () => {
    const calls: string[] = []
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch
    try {
      openBrowserUrl({ sessionId: SESSION, url: PREVIEW, ports: PORTS })
      openBrowserUrl({ sessionId: SESSION, url: ELSEWHERE, ports: PORTS })
      openBrowserUrl({ sessionId: SESSION, url: PREVIEW, ports: PORTS })
      await tick()
      expect(stateOf().tabs[0]?.load.seq).toBe(2)
      expect(calls.filter((url) => url === '/desktop/pane')).toEqual([])
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
