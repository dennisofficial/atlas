import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

type NavigationReport = { id: string; url: string }
type TitleReport = { id: string; title: string }

const navigationListeners = new Set<(report: unknown) => void>()
const titleListeners = new Set<(report: unknown) => void>()
let bridgeRegistrations = 0

const bridge = {
  onPaneNavigated: (listener: (report: unknown) => void) => {
    bridgeRegistrations += 1
    navigationListeners.add(listener)
  },
  onPaneTitled: (listener: (report: unknown) => void) => {
    bridgeRegistrations += 1
    titleListeners.add(listener)
  },
}

const emitNavigation = (report: NavigationReport) => {
  for (const listener of navigationListeners) listener(report)
}

const emitTitle = (report: TitleReport) => {
  for (const listener of titleListeners) listener(report)
}

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

type Tab = { url: string; title: string | undefined }

async function mountReportListener(threadId: string) {
  const { createRoot } = await import('react-dom/client')
  const { PaneReports } = await import('../desktop/pane-reports')
  const { currentUrlOf } = await import('../../../data/preview-browser/browser-model')
  const { activeTabOf } = await import('../../../data/preview-browser/browser-model')
  const { usePreviewBrowser } = await import('../../../data/preview-browser/use-preview-browser')

  const seen: Tab[] = []
  function Probe() {
    const tab = activeTabOf(usePreviewBrowser(threadId).state)
    if (tab !== undefined) seen.push({ url: currentUrlOf(tab), title: tab.title })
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
  const last = () => seen.at(-1) as Tab
  return { root, last }
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Reflect.set(window, 'atlasDesktop', bridge)
})

afterAll(async () => {
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

afterEach(() => {
  navigationListeners.clear()
  titleListeners.clear()
  bridgeRegistrations = 0
  Reflect.set(window, 'atlasDesktop', { ...bridge })
})

describe('a report from the built-in browser', () => {
  it('moves the tab to the address the browser landed on', async () => {
    const { last } = await mountReportListener('thread-moves')
    await act(async () =>
      emitNavigation({ id: 'pane:thread-moves:tab-1', url: 'https://a.test/next' }),
    )
    await settle()
    expect(last().url).toBe('https://a.test/next')
  })

  it('keeps the tab title until the browser reports a new one', async () => {
    const { last } = await mountReportListener('thread-titles')
    await act(async () => emitTitle({ id: 'pane:thread-titles:tab-1', title: 'Inbox' }))
    await settle()
    expect(last().title).toBe('Inbox')
    await act(async () =>
      emitNavigation({ id: 'pane:thread-titles:tab-1', url: 'https://a.test/next' }),
    )
    await settle()
    expect(last()).toEqual({ url: 'https://a.test/next', title: 'Inbox' })
    await act(async () => emitTitle({ id: 'pane:thread-titles:tab-1', title: 'Files' }))
    await settle()
    expect(last().title).toBe('Files')
  })

  it('ignores an address that is not a web page', async () => {
    const { last } = await mountReportListener('thread-offweb')
    const before = last().url
    await act(async () => emitNavigation({ id: 'pane:thread-offweb:tab-1', url: 'about:blank' }))
    await settle()
    expect(last().url).toBe(before)
  })

  it('ignores a report about a target this session does not hold', async () => {
    const { last } = await mountReportListener('thread-stranger')
    const before = last()
    await act(async () =>
      emitNavigation({ id: 'pane:other-thread:tab-1', url: 'https://a.test/x' }),
    )
    await settle()
    expect(last()).toEqual(before)
  })

  it('registers with the app once, however often the page mounts it', async () => {
    for (const threadId of ['thread-first', 'thread-second']) {
      const { root } = await mountReportListener(threadId)
      await act(async () => root.unmount())
    }

    expect(bridgeRegistrations).toBe(2)
  })
})
