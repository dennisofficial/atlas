import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act, useState } from 'react'

import {
  activateTab,
  activeTabOf,
  closeTab,
  freshBrowser,
  openTab,
  type BrowserState,
} from '@/features/threads/data/preview-browser/browser-model'
import {
  resetPreviewBrowsers,
  updatePreviewBrowser,
} from '@/features/threads/data/preview-browser/use-preview-browser'
import { resetPaneAvailability } from '@/features/threads/panel/preview/desktop/pane-client'
import { resetPaneStates } from '@/features/threads/panel/preview/desktop/pane-state'

import { useBrowserCommands, type BrowserCommands } from '../use-browser-commands'

type CloseReport = { activeId: string | undefined }

const threeTabs = (activeId: string): BrowserState => {
  const second = openTab({ state: freshBrowser() })
  const third = openTab({ state: second })
  return activateTab({ state: third, id: activeId })
}

const nativeCloses: string[] = []
const reports: CloseReport[] = []
let held: BrowserState | undefined
let live: BrowserCommands | undefined

const bridge = {
  sendPaneCommand: async (request: { id?: string; kind: string }) => {
    if (request.kind === 'close' && request.id !== undefined) nativeCloses.push(request.id)
    return true
  },
  onPaneEvent: () => undefined,
  offPaneEvent: () => undefined,
  focusHost: async () => true,
}

function Probe(props: { initial: BrowserState }) {
  const [state, setState] = useState(props.initial)
  held = state
  live = useBrowserCommands({
    sessionId: 's1',
    tab: activeTabOf(state),
    ports: [],
    shell: true,
    update: (change) => {
      const next = change({ state })
      setState(next)
      return next
    },
    run: async () => true,
    onClosed: (report) => {
      reports.push(report)
    },
  })
  return null
}

async function mount(initial: BrowserState) {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<Probe initial={initial} />))
  await act(async () => new Promise<void>((done) => setTimeout(done, 0)))
  return { root }
}

const close = (id: string) =>
  act(async () => {
    if (live === undefined) throw new Error('no commands')
    live.close(id)
    await new Promise<void>((done) => setTimeout(done, 0))
  })

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Reflect.set(window, 'atlasDesktop', bridge)
})

beforeEach(() => {
  nativeCloses.length = 0
  reports.length = 0
  held = undefined
  live = undefined
  document.body.replaceChildren()
  window.localStorage.clear()
  resetPreviewBrowsers()
  resetPaneStates()
  resetPaneAvailability()
})

afterEach(() => {
  window.localStorage.clear()
  resetPreviewBrowsers()
  resetPaneStates()
  resetPaneAvailability()
})

afterAll(async () => {
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('closing a tab', () => {
  it('hands focus to the tab the browser model selects', async () => {
    const { root } = await mount(threeTabs('tab-1'))
    await close('tab-1')
    expect(held?.activeId).toBe('tab-2')
    expect(reports).toEqual([{ activeId: 'tab-2' }])
    expect(nativeCloses).toEqual(['pane:s1:tab-1'])
    await act(async () => root.unmount())
  })

  it('hands focus to the following tab when the middle tab closes', async () => {
    const { root } = await mount(threeTabs('tab-2'))
    await close('tab-2')
    expect(held?.activeId).toBe('tab-3')
    expect(reports).toEqual([{ activeId: 'tab-3' }])
    expect(nativeCloses).toEqual(['pane:s1:tab-2'])
    await act(async () => root.unmount())
  })

  it('keeps focus where it is when a background tab closes', async () => {
    const { root } = await mount(threeTabs('tab-1'))
    await close('tab-3')
    expect(held?.activeId).toBe('tab-1')
    expect(reports).toEqual([])
    expect(nativeCloses).toEqual(['pane:s1:tab-3'])
    await act(async () => root.unmount())
  })

  it('reports no active tab when the last tab closes', async () => {
    const { root } = await mount(freshBrowser())
    await close('tab-1')
    expect(held?.activeId).toBeUndefined()
    expect(reports).toEqual([{ activeId: undefined }])
    expect(nativeCloses).toEqual(['pane:s1:tab-1'])
    await act(async () => root.unmount())
  })

  it('reports once for each close in a row', async () => {
    const { root } = await mount(threeTabs('tab-1'))
    await close('tab-1')
    await close('tab-2')
    expect(held?.activeId).toBe('tab-3')
    expect(reports).toEqual([{ activeId: 'tab-2' }, { activeId: 'tab-3' }])
    expect(nativeCloses).toEqual(['pane:s1:tab-1', 'pane:s1:tab-2'])
    await act(async () => root.unmount())
  })
})

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 20)))

const mountBrowser = async () => {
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
  return { host, root }
}

const newTabAction = (host: HTMLElement) =>
  [...host.querySelectorAll('button')].find((button) =>
    (button.textContent ?? '').includes('New tab'),
  )

describe('closing the last tab in the browser panel', () => {
  it('focuses the New tab action after the close, and never unasked', async () => {
    const first = await mountBrowser()
    const closeButton = [...first.host.querySelectorAll('button')].find((button) =>
      (button.getAttribute('aria-label') ?? '').startsWith('Close '),
    )
    if (closeButton === undefined) throw new Error('no close button')
    expect(document.activeElement).not.toBe(newTabAction(first.host))

    await act(async () => closeButton.click())
    await settle()

    expect(first.host.textContent).toContain('No tabs open')
    const focused = document.activeElement
    expect(focused).toBe(newTabAction(first.host))
    expect(first.host.contains(focused)).toBe(true)

    const open = newTabAction(first.host)
    if (open === undefined) throw new Error('no new tab action')
    await act(async () => open.click())
    await settle()
    const composer = document.createElement('textarea')
    document.body.append(composer)
    composer.focus()
    await act(async () => {
      updatePreviewBrowser({
        threadId: 's1',
        observed: true,
        change: ({ state }) => closeTab({ state, id: state.activeId ?? '' }),
      })
    })
    await settle()
    expect(first.host.textContent).toContain('No tabs open')
    expect(document.activeElement === composer).toBe(true)
    await act(async () => first.root.unmount())

    const second = await mountBrowser()
    expect(second.host.textContent).toContain('No tabs open')
    expect(document.activeElement).not.toBe(newTabAction(second.host))
    await act(async () => second.root.unmount())
  })
})
