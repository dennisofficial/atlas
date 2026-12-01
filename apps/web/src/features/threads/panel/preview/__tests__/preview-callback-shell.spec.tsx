import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act, type ReactNode } from 'react'
import type { Root } from 'react-dom/client'

import { EPreviewStatus, type PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'
import { DESKTOP_PREVIEW_CALLBACK_EVENT } from '@dltech/atlas-wire/web'

import {
  activeTabOf,
  type BrowserState,
  currentUrlOf,
  freshBrowser,
  openTab,
} from '../../../data/preview-browser/browser-model'
import {
  resetPreviewBrowsers,
  updatePreviewBrowser,
  usePreviewBrowser,
} from '../../../data/preview-browser/use-preview-browser'
import { resetPaneAvailability } from '../desktop/pane-client'
import { resetFrameRegistry, type VisibleSlot, useFrameRegistry } from '../frame-registry'
import { ETabPage } from '../tab-page'

const THREAD = 'thread-1'
const TAB = 'tab-2'
const ORIGIN = 'https://3000-abcdefghij.byatlas.dev'
const PREVIEW_URL = `${ORIGIN}/login`
const CALLBACK = '/api/auth/callback/google?code=c&state=s'

const PORT: PreviewPort = {
  id: 'service:web',
  port: 3000,
  label: 'web',
  url: ORIGIN,
  status: EPreviewStatus.Live,
}

const PAGE = { kind: ETabPage.Frame, port: PORT } as const

const originalFetch = globalThis.fetch
const hosts: HTMLElement[] = []
const roots: Root[] = []

const answerWith = (status: number) => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ ok: status === 200 }), { status })) as typeof fetch
}

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 20)))

const seedBrowser = (url: string) => {
  updatePreviewBrowser({
    threadId: THREAD,
    change: () => openTab({ state: freshBrowser(), url }),
  })
}

type Held = { visible: VisibleSlot | undefined; state: BrowserState | undefined }

async function mountView() {
  const { createRoot } = await import('react-dom/client')
  const { PreviewFrameLayer } = await import('../preview-frame-layer')
  const { PreviewTabBody } = await import('../preview-tab-body')

  const held: Held = { visible: undefined, state: undefined }
  function Probe() {
    held.visible = useFrameRegistry().visible
    held.state = usePreviewBrowser(THREAD).state
    return null
  }

  const host = document.createElement('div')
  document.body.append(host)
  hosts.push(host)
  const root = createRoot(host)
  roots.push(root)
  const view: ReactNode = (
    <>
      <PreviewTabBody
        threadId={THREAD}
        tabId={TAB}
        url={PREVIEW_URL}
        page={PAGE}
        ports={[PORT]}
        onNavigate={() => undefined}
      />
      <PreviewFrameLayer />
      <Probe />
    </>
  )
  await act(async () => root.render(view))
  await settle()
  return { held, root }
}

async function readVisibleSlot(): Promise<VisibleSlot | undefined> {
  const { createRoot } = await import('react-dom/client')
  const held: { visible: VisibleSlot | undefined } = { visible: undefined }
  function Probe() {
    held.visible = useFrameRegistry().visible
    return null
  }
  const host = document.createElement('div')
  document.body.append(host)
  hosts.push(host)
  const root = createRoot(host)
  await act(async () => root.render(<Probe />))
  await act(async () => root.unmount())
  return held.visible
}

async function unmountView(root: Root) {
  const at = roots.indexOf(root)
  if (at >= 0) roots.splice(at, 1)
  await act(async () => root.unmount())
}

const fireCallback = async () => {
  await act(async () => {
    window.dispatchEvent(new CustomEvent(DESKTOP_PREVIEW_CALLBACK_EVENT, { detail: CALLBACK }))
  })
  await settle()
}

const openUrl = (state: BrowserState | undefined): string => {
  const tab = state === undefined ? undefined : activeTabOf(state)
  return tab === undefined ? '' : currentUrlOf(tab)
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  globalThis.fetch = originalFetch
  await unregisterDom()
})

beforeEach(() => {
  resetPaneAvailability()
  resetPreviewBrowsers()
  resetFrameRegistry()
})

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  for (const host of hosts.splice(0)) host.remove()
  resetPaneAvailability()
  resetFrameRegistry()
  resetPreviewBrowsers()
  globalThis.fetch = originalFetch
})

describe('a callback while the shell owns the preview', () => {
  it('opens a callback tab on the preview origin the shell slot shows', async () => {
    answerWith(200)
    seedBrowser(PREVIEW_URL)
    const { held } = await mountView()

    expect(held.visible?.threadId).toBe(THREAD)
    expect(held.visible?.tabId).toBe(TAB)
    expect(held.state?.tabs).toHaveLength(2)

    await fireCallback()

    expect(held.state?.tabs).toHaveLength(3)
    expect(openUrl(held.state)).toBe(`${ORIGIN}${CALLBACK}`)
  })

  it('draws no embedded browser over the shell pane', async () => {
    answerWith(200)
    seedBrowser(PREVIEW_URL)
    await mountView()
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })

  it('drops the visible slot from the registry when the tab body unmounts', async () => {
    answerWith(200)
    seedBrowser(PREVIEW_URL)
    const { root } = await mountView()
    await unmountView(root)
    expect(await readVisibleSlot()).toBeUndefined()
  })
})

describe('a callback while the preview is drawn in the page', () => {
  it('opens exactly one callback tab', async () => {
    answerWith(404)
    seedBrowser(PREVIEW_URL)
    const { held } = await mountView()

    expect(held.visible?.tabId).toBe(TAB)

    await fireCallback()

    expect(held.state?.tabs).toHaveLength(3)
    expect(openUrl(held.state)).toBe(`${ORIGIN}${CALLBACK}`)
  })
})
