import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { EDesktopShortcut } from '../desktop-shortcut'
import { dispatchShortcut, resetShortcutTargets } from '../desktop-shortcut-targets'
import { useDesktopHistory, type DesktopHistoryPort } from '../use-desktop-history'

const port = (calls: string[]): DesktopHistoryPort => ({
  back: () => calls.push('back'),
  forward: () => calls.push('forward'),
})

function Probe(props: { enabled: boolean; navigation: DesktopHistoryPort }) {
  useDesktopHistory({ enabled: props.enabled, navigation: props.navigation })
  return null
}

const shortcut = (action: EDesktopShortcut) => dispatchShortcut({ shortcut: { action } })

async function mount(props: { enabled: boolean; navigation: DesktopHistoryPort }) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<Probe {...props} />))
  return {
    rerender: (next: { enabled: boolean; navigation: DesktopHistoryPort }) =>
      act(async () => root.render(<Probe {...next} />)),
    unmount: () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})
afterAll(async () => unregisterDom())
afterEach(() => {
  resetShortcutTargets()
  document.body.replaceChildren()
})

describe('useDesktopHistory', () => {
  it('moves the port back and forward', async () => {
    const calls: string[] = []
    const mounted = await mount({ enabled: true, navigation: port(calls) })

    expect(shortcut(EDesktopShortcut.Back)).toBe(true)
    expect(shortcut(EDesktopShortcut.Forward)).toBe(true)
    expect(calls).toEqual(['back', 'forward'])
    expect(shortcut(EDesktopShortcut.Reload)).toBe(false)
    await mounted.unmount()
  })

  it('registers nothing while it is disabled', async () => {
    const calls: string[] = []
    const mounted = await mount({ enabled: false, navigation: port(calls) })

    expect(shortcut(EDesktopShortcut.Back)).toBe(false)
    expect(calls).toEqual([])
    await mounted.unmount()
  })

  it('follows the newest port without registering twice', async () => {
    const first: string[] = []
    const second: string[] = []
    const mounted = await mount({ enabled: true, navigation: port(first) })
    await mounted.rerender({ enabled: true, navigation: port(second) })

    expect(shortcut(EDesktopShortcut.Forward)).toBe(true)
    expect(first).toEqual([])
    expect(second).toEqual(['forward'])
    await mounted.unmount()
    expect(shortcut(EDesktopShortcut.Back)).toBe(false)
  })
})
