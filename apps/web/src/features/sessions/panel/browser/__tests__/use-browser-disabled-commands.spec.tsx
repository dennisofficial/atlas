import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EDesktopShortcut } from '@/features/desktop/desktop-shortcut'
import {
  activeTabOf,
  freshBrowser,
  openTab,
  type BrowserState,
  type BrowserTab,
} from '@/features/threads/data/preview-browser/browser-model'
import type { PaneCommand } from '@/features/threads/panel/preview/desktop/pane-command'
import { EBrowserZoomDirection } from '@/features/threads/panel/preview/desktop/pane-command'

import { useBrowserCommands, type BrowserCommands } from '../use-browser-commands'
import { runBrowserShortcut } from '../use-browser-shortcuts'

const PAGE_URL = 'http://localhost:4321'

const staticTab = (): BrowserTab | undefined => activeTabOf(freshBrowser())

const liveTab = (): BrowserTab | undefined =>
  activeTabOf(openTab({ state: { tabs: [], activeId: undefined, nextId: 1 }, url: PAGE_URL }))

let sent: PaneCommand[] = []
let updates = 0
let store: BrowserState = freshBrowser()
let live: BrowserCommands | undefined

function Probe(props: { tab: BrowserTab | undefined; shell: boolean }) {
  const commands = useBrowserCommands({
    sessionId: 's1',
    tab: props.tab,
    ports: [],
    shell: props.shell,
    update: (change) => {
      updates += 1
      store = change({ state: store })
      return store
    },
    run: async (command) => {
      sent.push(command)
      return false
    },
  })
  live = commands
  return null
}

async function mount(args: { tab: BrowserTab | undefined; shell: boolean }) {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<Probe {...args} />))
  await act(async () => new Promise<void>((done) => setTimeout(done, 0)))
  return { root }
}

const press = (action: EDesktopShortcut) =>
  act(async () => {
    if (live === undefined) throw new Error('no commands')
    runBrowserShortcut({
      shortcut: { action },
      tabs: [{ id: 'tab-1' }],
      activeId: 'tab-1',
      commands: live,
      find: () => undefined,
    })
    await new Promise<void>((done) => setTimeout(done, 0))
  })

const PAGE_ONLY = [
  EDesktopShortcut.Reload,
  EDesktopShortcut.ReloadIgnoringCache,
  EDesktopShortcut.Stop,
  EDesktopShortcut.Back,
  EDesktopShortcut.Forward,
  EDesktopShortcut.ZoomIn,
  EDesktopShortcut.ZoomOut,
  EDesktopShortcut.ZoomReset,
]

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})

beforeEach(() => {
  sent = []
  updates = 0
  store = freshBrowser()
  live = undefined
  document.body.replaceChildren()
})

afterAll(async () => unregisterDom())

describe('page commands before the tab has a page', () => {
  it('sends nothing and refuses nothing from the shortcuts', async () => {
    const { root } = await mount({ tab: staticTab(), shell: true })
    for (const action of PAGE_ONLY) await press(action)
    expect(sent).toEqual([])
    expect(updates).toBe(0)
    expect(live?.refusal).toBeNull()
    await act(async () => root.unmount())
  })

  it('does the same with no tab at all', async () => {
    const { root } = await mount({ tab: undefined, shell: true })
    for (const action of PAGE_ONLY) await press(action)
    expect(sent).toEqual([])
    expect(live?.refusal).toBeNull()
    await act(async () => root.unmount())
  })

  it('answers the zoom shortcut as not handled', async () => {
    const { root } = await mount({ tab: staticTab(), shell: true })
    let handled = true
    await act(async () => {
      handled = live?.zoom(EBrowserZoomDirection.In) ?? true
    })
    expect(handled).toBe(false)
    expect(sent).toEqual([])
    await act(async () => root.unmount())
  })
})

describe('page commands on a real page', () => {
  it('still sends the existing native commands', async () => {
    const { root } = await mount({ tab: liveTab(), shell: true })
    await press(EDesktopShortcut.Reload)
    await press(EDesktopShortcut.ReloadIgnoringCache)
    await press(EDesktopShortcut.Back)
    await press(EDesktopShortcut.Forward)
    await press(EDesktopShortcut.Stop)
    expect(sent).toEqual([
      { kind: 'reload' },
      { kind: 'reloadIgnoringCache' },
      { kind: 'back' },
      { kind: 'forward' },
      { kind: 'stop' },
    ])
    await act(async () => root.unmount())
  })

  it('keeps the stored-browser fallback when there is no shell', async () => {
    const { root } = await mount({ tab: liveTab(), shell: false })
    await press(EDesktopShortcut.Reload)
    expect(sent).toEqual([])
    expect(updates).toBe(1)
    await act(async () => root.unmount())
  })
})
