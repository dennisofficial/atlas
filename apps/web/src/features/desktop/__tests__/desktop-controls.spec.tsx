import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { resetShortcutTargets } from '../desktop-shortcut-targets'
import { DesktopControls } from '../desktop-controls'
import { QUIT_TITLE } from '../quit-confirmation'

type Answer = { requestId: number; approved: boolean }

let answers: Answer[] = []
let quit: ((raw: unknown) => void) | undefined
let shortcut: ((raw: unknown) => void) | undefined

const bridge = {
  onShortcut: (listener: (raw: unknown) => void) => {
    shortcut = listener
  },
  offShortcut: () => {
    shortcut = undefined
  },
  onQuitRequest: (listener: (raw: unknown) => void) => {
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

async function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<DesktopControls />))
  await settle()
  return { host, unmount: () => act(async () => root.unmount()) }
}

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Reflect.set(window, 'atlasDesktop', bridge)
})

afterEach(async () => {
  answers = []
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

describe('the quit confirmation', () => {
  it('asks with the design system dialog and answers No without quitting', async () => {
    const { unmount } = await mount()
    await emitQuit({ requestId: 7 })
    await settle()
    expect(document.body.textContent).toContain(QUIT_TITLE)
    expect(document.body.textContent).toContain('Your sessions remain available.')
    expect(document.body.textContent).not.toContain('sessions stop running')

    await click('No')
    await settle()
    expect(answers).toEqual([{ requestId: 7, approved: false }])
    expect(document.body.textContent).not.toContain(QUIT_TITLE)
    await unmount()
  })

  it('answers Yes once from the same prompt', async () => {
    const { unmount } = await mount()
    await emitQuit({ requestId: 7 })
    await emitQuit({ requestId: 7 })
    await settle()
    expect(document.body.textContent?.split(QUIT_TITLE).length).toBe(2)

    await click('Yes')
    await settle()
    expect(answers).toEqual([{ requestId: 7, approved: true }])
    await unmount()
  })

  it('takes a repeated request as a new prompt', async () => {
    const { unmount } = await mount()
    await emitQuit({ requestId: 1 })
    await settle()
    await emitQuit({ requestId: 2 })
    await settle()
    await click('Yes')
    await settle()
    expect(answers).toEqual([{ requestId: 2, approved: true }])
    await unmount()
  })

  it('answers No on Escape', async () => {
    const { unmount } = await mount()
    await emitQuit({ requestId: 5 })
    await settle()
    const dialog = document.querySelector('[data-slot="alert-dialog-content"]')
    if (dialog === null) throw new Error('no dialog')
    await act(async () => {
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    await settle()
    expect(answers).toEqual([{ requestId: 5, approved: false }])
    await unmount()
  })

  it('treats CmdW as No while the prompt is open', async () => {
    const { unmount } = await mount()
    await emitQuit({ requestId: 4 })
    await settle()
    await emitShortcut({ action: 'close-tab' })
    await settle()
    expect(answers).toEqual([{ requestId: 4, approved: false }])
    await unmount()
  })

  it('ignores an unknown or malformed event', async () => {
    const { unmount } = await mount()
    await emitQuit({ requestId: 'seven' })
    await emitShortcut({ action: 'close-window' })
    await emitShortcut(null)
    await settle()
    expect(document.body.textContent).not.toContain(QUIT_TITLE)
    expect(answers).toEqual([])
    await unmount()
  })

  it('stays quiet without a desktop bridge', async () => {
    Reflect.deleteProperty(window, 'atlasDesktop')
    const { unmount } = await mount()
    await emitQuit({ requestId: 9 })
    expect(document.body.textContent).not.toContain(QUIT_TITLE)
    expect(answers).toEqual([])
    await unmount()
  })
})
