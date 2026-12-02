import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { EDesktopShortcut } from '../desktop-shortcut'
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
let releases: ((accepted: boolean) => void)[] = []
let quit: Listener | undefined
let shortcut: Listener | undefined
let closed: string[] = []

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
    return new Promise<boolean>((done) => {
      releases.push(done)
    })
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

const emitShortcut = (raw: unknown) =>
  act(async () => {
    shortcut?.(raw)
  })

const click = (text: string) =>
  act(async () => {
    const button = [...document.querySelectorAll('button')].find(
      (held) => (held.textContent ?? '').trim() === text,
    )
    if (button === undefined) throw new Error(`no button ${text}`)
    button.click()
  })

const accept = (approved: boolean) =>
  act(async () => {
    releases.shift()?.(approved)
    await new Promise<void>((done) => setTimeout(done, 0))
  })

async function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<DesktopControls />))
  await settle()
  return { host, unmount: () => act(async () => root.unmount()) }
}

const registerFileTarget = () => {
  const element = document.createElement('div')
  document.body.append(element)
  registerShortcutTarget({
    kind: EShortcutTargetKind.File,
    element: () => element,
    paneId: () => undefined,
    run: (held) => {
      closed.push(held.action)
      return true
    },
  })
}

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Reflect.set(window, 'atlasDesktop', bridge)
})

afterEach(async () => {
  answers = []
  releases = []
  closed = []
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

describe('a quit request answered twice', () => {
  it('ignores the repeat and lets the next CmdW close the file', async () => {
    registerFileTarget()
    const { unmount } = await mount()
    await emitQuit({ requestId: 7 })
    await settle()
    await click('No')
    await emitQuit({ requestId: 7 })
    await settle()
    expect(document.body.textContent).toContain(QUIT_TITLE)

    await accept(false)
    await settle()
    expect(answers).toEqual([{ requestId: 7, approved: false }])
    expect(document.body.textContent).not.toContain(QUIT_TITLE)

    await emitShortcut({ action: EDesktopShortcut.CloseTab })
    await settle()
    expect(answers).toEqual([{ requestId: 7, approved: false }])
    expect(closed).toEqual([EDesktopShortcut.CloseTab])
    await unmount()
  })

  it('keeps a newer request that arrives while the answer is pending', async () => {
    const { unmount } = await mount()
    await emitQuit({ requestId: 7 })
    await settle()
    await click('No')
    await emitQuit({ requestId: 8 })
    await settle()
    await accept(false)
    await settle()
    expect(answers).toEqual([{ requestId: 7, approved: false }])
    expect(document.body.textContent).toContain(QUIT_TITLE)

    await click('Yes')
    await settle()
    expect(answers).toEqual([
      { requestId: 7, approved: false },
      { requestId: 8, approved: true },
    ])
    await accept(true)
    await settle()
    expect(document.body.textContent).not.toContain(QUIT_TITLE)
    await unmount()
  })
})
