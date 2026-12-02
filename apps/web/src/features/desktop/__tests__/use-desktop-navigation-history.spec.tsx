import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

const calls: string[] = []
const realNavigation = { ...(await import('next/navigation')) }

const router = {
  back: () => calls.push('back'),
  forward: () => calls.push('forward'),
}

mock.module('next/navigation', () => ({ ...realNavigation, useRouter: () => router }))

const { EDesktopShortcut } = await import('../desktop-shortcut')
const { dispatchShortcut, resetShortcutTargets } = await import('../desktop-shortcut-targets')
const { useDesktopNavigation } = await import('../use-desktop-navigation')

const shortcut = async (action: (typeof EDesktopShortcut)[keyof typeof EDesktopShortcut]) =>
  dispatchShortcut({ shortcut: { action } })

function Probe(props: { desktop: boolean }) {
  useDesktopNavigation(props.desktop)
  return null
}

async function mount(desktop: boolean) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<Probe desktop={desktop} />))
  return { unmount: () => act(async () => root.unmount()) }
}

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})
afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})
afterEach(() => {
  calls.length = 0
  resetShortcutTargets()
  document.body.replaceChildren()
})

describe('useDesktopNavigation history', () => {
  it('moves the Next router back and forward on the desktop', async () => {
    const mounted = await mount(true)

    expect(await shortcut(EDesktopShortcut.Back)).toBe(true)
    expect(await shortcut(EDesktopShortcut.Forward)).toBe(true)
    expect(calls).toEqual(['back', 'forward'])
    await mounted.unmount()
  })

  it('leaves the browser history alone on the web', async () => {
    const mounted = await mount(false)

    expect(await shortcut(EDesktopShortcut.Back)).toBe(false)
    expect(calls).toEqual([])
    await mounted.unmount()
  })
})
