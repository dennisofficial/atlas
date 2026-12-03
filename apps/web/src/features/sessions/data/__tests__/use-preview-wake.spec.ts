import { mock } from 'bun:test'

import type { Root } from 'react-dom/client'

import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

const wakes: string[] = []

const realApiClient = { ...(await import('@/lib/api-client')) }

mock.module('@/lib/api-client', () => ({
  cloudCall: <T>(promise: Promise<T>): Promise<T> => promise,
  api: {
    sessions: {
      wakePod: {
        mutate: (input: { sessionId: string }) => {
          wakes.push(input.sessionId)
          return Promise.resolve({ state: 'waking' })
        },
      },
    },
  },
}))

const { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } = await import(
  'bun:test'
)
const { act, createElement } = await import('react')
const { createRoot } = await import('react-dom/client')
const { registerDom, unregisterDom } = await import('@/lib/__tests__/happy-dom-globals')
const { EPodPowerPhase } = await import('@dltech/atlas-core')
const { EPreviewStatus } = await import('@dltech/atlas-ui/ai/preview-browser')
const { openTab } = await import('@/features/threads/data/preview-browser/browser-model')
const { resetPreviewBrowsers, updatePreviewBrowser, usePreviewBrowser } = await import(
  '@/features/threads/data/preview-browser/use-preview-browser'
)
const { usePreviewWake } = await import('../use-preview-wake')
const { openBrowserUrl } = await import('@/features/sessions/panel/browser/open-browser')

const SESSION = 'ses_1'
const PREVIEW = 'https://4321-abc.byatlas.dev/'
const PORTS: PreviewPort[] = [
  {
    id: 'service:svc1',
    port: 4321,
    label: 'web',
    url: PREVIEW,
    status: EPreviewStatus.Live,
  },
]

const opened: string[] = []

type Sent = { id?: string; kind: string }

const sent: Sent[] = []

const tick = () => new Promise<void>((done) => setTimeout(done, 0))

const withNativeBridge = (): void => {
  Reflect.set(window, 'atlasDesktop', {
    onPaneEvent: () => undefined,
    sendPaneCommand: (request: Sent) => {
      sent.push(request)
      return Promise.resolve(true)
    },
  })
}

const dropNativeBridge = (): void => {
  Reflect.deleteProperty(window, 'atlasDesktop')
}

function Probe(props: { power: EPodPowerPhase | undefined }) {
  const open = usePreviewWake({
    sessionId: SESSION,
    power: props.power,
    ports: PORTS,
    open: (url) => {
      opened.push(url)
      openBrowserUrl({ sessionId: SESSION, url, ports: PORTS })
    },
  })
  const { state } = usePreviewBrowser(SESSION)
  return createElement('button', {
    type: 'button',
    'data-open': '',
    'data-seqs': state.tabs.map((tab) => tab.load.seq).join(','),
    onClick: () => open(PREVIEW),
  })
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('@/lib/api-client', () => realApiClient)
  await unregisterDom()
})

const roots: Root[] = []

beforeEach(() => {
  resetPreviewBrowsers()
  try {
    window.localStorage.clear()
  } catch {}
  resetPreviewBrowsers()
  opened.length = 0
  wakes.length = 0
  sent.length = 0
})

afterEach(async () => {
  await act(async () => {
    for (const root of roots) root.unmount()
  })
  roots.length = 0
  document.body.innerHTML = ''
})

async function mount(): Promise<{
  container: HTMLDivElement
  renderWith: (node: unknown) => Promise<void>
}> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  roots.push(root)
  return {
    container,
    renderWith: async (node) => {
      await act(async () => root.render(node))
    },
  }
}

const clickOpen = async (container: HTMLDivElement): Promise<void> => {
  await act(async () => {
    container
      .querySelector('[data-open]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

const seqs = (container: HTMLDivElement): string | null | undefined =>
  container.querySelector('[data-seqs]')?.getAttribute('data-seqs')

describe('usePreviewWake', () => {
  it('opens at once on an awake pod without asking for a wake', async () => {
    const { container, renderWith } = await mount()
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    await clickOpen(container)
    expect(opened).toEqual([PREVIEW])
    expect(wakes).toEqual([])
  })

  it('opens at once on a sleeping pod and asks for a wake behind the request', async () => {
    const { container, renderWith } = await mount()
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Asleep }))
    await clickOpen(container)
    expect(wakes).toEqual([SESSION])
    expect(opened).toEqual([PREVIEW])
  })

  it('opens at once while the pod starts, without a second wake', async () => {
    const { container, renderWith } = await mount()
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Starting }))
    await clickOpen(container)
    expect(wakes).toEqual([])
    expect(opened).toEqual([PREVIEW])
  })

  it('reloads a preview already on screen once when the pod wakes', async () => {
    updatePreviewBrowser({
      threadId: SESSION,
      change: ({ state }) => openTab({ state, url: PREVIEW }),
    })
    const { container, renderWith } = await mount()
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Asleep }))
    expect(seqs(container)).toBe('0,0')
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Starting }))
    expect(seqs(container)).toBe('0,0')
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    expect(seqs(container)).toBe('0,1')
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    expect(seqs(container)).toBe('0,1')
  })

  it('reloads only the affected native tab once on a real wake', async () => {
    updatePreviewBrowser({
      threadId: SESSION,
      change: ({ state }) => openTab({ state, url: PREVIEW }),
    })
    updatePreviewBrowser({
      threadId: 'ses_2',
      change: ({ state }) => openTab({ state, url: PREVIEW }),
    })
    withNativeBridge()
    try {
      const { container, renderWith } = await mount()
      await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
      await renderWith(createElement(Probe, { power: EPodPowerPhase.Asleep }))
      await tick()
      expect(sent).toEqual([])
      await renderWith(createElement(Probe, { power: EPodPowerPhase.Starting }))
      await tick()
      expect(sent).toEqual([])
      await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
      await tick()
      expect(sent).toEqual([{ kind: 'reload', id: 'pane:ses_1:tab-2' }])
      await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
      await tick()
      expect(sent).toEqual([{ kind: 'reload', id: 'pane:ses_1:tab-2' }])
      expect(seqs(container)).toBe('0,1')
    } finally {
      dropNativeBridge()
    }
  })

  it('loads a preview once on the open and not again when the pod wakes', async () => {
    updatePreviewBrowser({
      threadId: SESSION,
      change: ({ state }) => openTab({ state, url: PREVIEW }),
    })
    const { container, renderWith } = await mount()
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Asleep }))
    expect(seqs(container)).toBe('0,0')
    await clickOpen(container)
    expect(seqs(container)).toBe('0,1')
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Starting }))
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    expect(seqs(container)).toBe('0,1')
  })

  it('does not reload while the pod stays awake', async () => {
    updatePreviewBrowser({
      threadId: SESSION,
      change: ({ state }) => openTab({ state, url: PREVIEW }),
    })
    const { container, renderWith } = await mount()
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    expect(seqs(container)).toBe('0,0')
  })

  it('reloads again only on the next wake', async () => {
    updatePreviewBrowser({
      threadId: SESSION,
      change: ({ state }) => openTab({ state, url: PREVIEW }),
    })
    const { container, renderWith } = await mount()
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Asleep }))
    expect(seqs(container)).toBe('0,0')
    await renderWith(createElement(Probe, { power: EPodPowerPhase.Running }))
    expect(seqs(container)).toBe('0,1')
  })
})
