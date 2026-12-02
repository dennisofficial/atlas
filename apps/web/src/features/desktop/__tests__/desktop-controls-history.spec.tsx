import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { EDesktopShortcut, type DesktopShortcut } from '../desktop-shortcut'
import {
  EShortcutTargetKind,
  registerShortcutTarget,
  resetShortcutTargets,
} from '../desktop-shortcut-targets'
import { DesktopControls } from '../desktop-controls'
import { QUIT_TITLE } from '../quit-confirmation'

type Answer = { requestId: number; approved: boolean }
type Listener = (raw: unknown) => void

let answers: Answer[] = []
let quit: Listener | undefined
let shortcut: Listener | undefined
let ran: string[] = []

const bridge = {
  onShortcut: (listener: Listener) => {
    shortcut = listener
  },
  offShortcut: () => {
    shortcut = undefined
  },
  onQuitRequest: (listener: Listener) => {
    quit = listener
  },
  offQuitRequest: () => {
    quit = undefined
  },
  answerQuit: async (payload: Answer) => {
    answers.push(payload)
    return true
  },
}

const settle = () =>
  act(async () => {
    await new Promise<void>((done) => setTimeout(done, 20))
    await new Promise<void>((done) => setTimeout(done, 20))
  })

const emitQuit = (raw: unknown) =>
  act(async () => {
    quit?.(raw)
  })

const emitShortcut = (action: EDesktopShortcut) =>
  act(async () => {
    shortcut?.({ action })
  })

const click = (text: string) =>
  act(async () => {
    const button = [...document.querySelectorAll('button')].find(
      (held) => (held.textContent ?? '').trim() === text,
    )
    if (button === undefined) throw new Error(`no button ${text}`)
    button.click()
  })

const mouse = (args: { at: Element; button: number }) =>
  act(async () => {
    const init = { button: args.button, bubbles: true, cancelable: true }
    const down = new MouseEvent('mousedown', init)
    const up = new MouseEvent('mouseup', init)
    const aux = new MouseEvent('auxclick', init)
    args.at.dispatchEvent(down)
    args.at.dispatchEvent(up)
    args.at.dispatchEvent(aux)
    return { down, up, aux }
  })

async function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<DesktopControls />))
  await settle()
  return { host, unmount: () => act(async () => root.unmount()) }
}

const appRoot = (): HTMLElement => {
  const element = document.createElement('div')
  element.textContent = 'transcript'
  document.body.append(element)
  return element
}

const browserRoot = (): { root: HTMLElement; chrome: HTMLButtonElement } => {
  const root = document.createElement('div')
  const chrome = document.createElement('button')
  chrome.textContent = 'address'
  root.append(chrome)
  document.body.append(root)
  return { root, chrome }
}

const registerApp = () =>
  registerShortcutTarget({
    kind: EShortcutTargetKind.Application,
    element: () => document.documentElement,
    paneId: () => undefined,
    run: (held) => {
      if (held.action !== EDesktopShortcut.Back && held.action !== EDesktopShortcut.Forward)
        return false
      ran.push(`app:${held.action}`)
      return true
    },
  })

const registerBrowser = (args: {
  root: Element
  handles?: (shortcut: DesktopShortcut) => boolean
}) =>
  registerShortcutTarget({
    kind: EShortcutTargetKind.Browser,
    element: () => args.root,
    paneId: () => 'pane:s1:tab-1',
    run: (held) => {
      if (args.handles !== undefined && !args.handles(held)) return false
      ran.push(`browser:${held.action}`)
      return true
    },
  })

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Reflect.set(window, 'atlasDesktop', bridge)
})

afterEach(async () => {
  answers = []
  ran = []
  quit = undefined
  shortcut = undefined
  resetShortcutTargets()
  Reflect.set(window, 'atlasDesktop', bridge)
  document.body.replaceChildren()
  await settle()
})

afterAll(async () => {
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('desktop history inside the controls root', () => {
  it('runs a host back from the keyboard when no browser holds the focus', async () => {
    registerApp()
    const { unmount } = await mount()

    await emitShortcut(EDesktopShortcut.Back)
    await settle()
    expect(ran).toEqual(['app:back'])
    await unmount()
  })

  it('keeps a focused browser on its own history', async () => {
    const { root, chrome } = browserRoot()
    registerBrowser({ root })
    registerApp()
    const { unmount } = await mount()

    await act(async () => chrome.focus())
    await emitShortcut(EDesktopShortcut.Back)
    await settle()
    expect(ran).toEqual(['browser:back'])
    await unmount()
  })

  it('takes a mouse back over the app root to the app', async () => {
    registerApp()
    const { unmount } = await mount()

    const events = await mouse({ at: appRoot(), button: 3 })
    expect(ran).toEqual(['app:back'])
    expect(events.up.defaultPrevented).toBe(true)
    await unmount()
  })

  it('takes a mouse forward over the browser chrome to the browser', async () => {
    const { root, chrome } = browserRoot()
    registerBrowser({ root })
    registerApp()
    const { unmount } = await mount()

    const events = await mouse({ at: chrome, button: 4 })
    expect(ran).toEqual(['browser:forward'])
    expect(events.aux.defaultPrevented).toBe(true)
    await unmount()
  })

  it('keeps a back behind the quit prompt and still answers No', async () => {
    registerApp()
    const { unmount } = await mount()
    await emitQuit({ requestId: 3 })
    await settle()
    expect(document.body.textContent).toContain(QUIT_TITLE)

    const events = await mouse({ at: appRoot(), button: 3 })
    expect(ran).toEqual([])
    expect(events.up.defaultPrevented).toBe(true)

    await click('No')
    await settle()
    expect(answers).toEqual([{ requestId: 3, approved: false }])
    expect(document.body.textContent).not.toContain(QUIT_TITLE)
    await unmount()
  })

  it('stops watching the mouse after it unmounts', async () => {
    registerApp()
    const { unmount } = await mount()
    await unmount()

    const events = await mouse({ at: appRoot(), button: 3 })
    expect(ran).toEqual([])
    expect(events.up.defaultPrevented).toBe(false)
  })
})
