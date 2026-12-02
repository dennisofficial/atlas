import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act, useCallback, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { EDesktopShortcut } from '@/features/desktop/desktop-shortcut'
import {
  EShortcutTargetKind,
  type ShortcutTarget,
} from '@/features/desktop/desktop-shortcut-targets'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { type SessionPaneState, useSessionPane } from '../pane-state'
import { ESessionPaneTab } from '../pane-tab'
import { useSessionCloseShortcut } from '../use-session-close-shortcut'

const calls: string[] = []
const registrations: ShortcutTarget[] = []
let active: ShortcutTarget | undefined

const register = (target: ShortcutTarget): (() => void) => {
  registrations.push(target)
  active = target
  return () => {
    if (active === target) active = undefined
  }
}

function Harness(props: {
  sessionId: string
  isMobile: boolean
  enabled: boolean
  onPane: (pane: SessionPaneState) => void
}) {
  const pane = useSessionPane(props.sessionId)
  const { onPane } = props
  useEffect(() => onPane(pane))
  const deselect = useCallback(() => calls.push('deselect'), [])
  useSessionCloseShortcut({
    enabled: props.enabled,
    sessionId: props.sessionId,
    pane,
    isMobile: props.isMobile,
    deselect,
    register,
  })
  return null
}

const roots = new Set<Root>()

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

beforeEach(() => {
  calls.length = 0
  registrations.length = 0
  active = undefined
  window.localStorage.clear()
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  document.body.innerHTML = ''
  window.localStorage.clear()
})

let mounts = 0

async function mount(args: { isMobile: boolean; enabled?: boolean; sessionId?: string }) {
  const sessionId = args.sessionId ?? `session-close-${++mounts}`
  const root = createRoot(document.createElement('div'))
  roots.add(root)
  let latest: SessionPaneState | null = null
  await act(async () =>
    root.render(
      <Harness
        sessionId={sessionId}
        isMobile={args.isMobile}
        enabled={args.enabled ?? true}
        onPane={(pane) => {
          latest = pane
        }}
      />,
    ),
  )
  const pane = () => {
    if (latest === null) throw new Error('the probe never rendered')
    return latest
  }
  return { sessionId, pane }
}

async function closeTab(): Promise<boolean> {
  let handled = false
  await act(async () => {
    handled = active?.run({ action: EDesktopShortcut.CloseTab }) ?? false
  })
  return handled
}

describe('useSessionCloseShortcut', () => {
  it('opens the details pane for an expanded desktop pane even when details are closed', async () => {
    const { pane } = await mount({ isMobile: false })
    await act(async () => {
      pane().setCollapsed(false)
      pane().setDetailsOpen(false)
    })
    expect(pane().detailsShown).toBe(false)
    expect(active?.kind).toBe(EShortcutTargetKind.Session)
    expect(active?.paneId()).toBeUndefined()
    expect(await closeTab()).toBe(true)
    expect(pane().detailsShown).toBe(true)
    expect(calls).toEqual([])
  })

  it('deselects instead of opening details when the desktop pane is collapsed despite a stale sheet flag', async () => {
    const { pane } = await mount({ isMobile: false })
    await act(async () => pane().setSheetOpen(true))
    expect(pane().collapsed).toBe(true)
    expect(await closeTab()).toBe(true)
    expect(calls).toEqual(['deselect'])
  })

  it('opens details on the narrow session sheet, then deselects on the next close', async () => {
    const { sessionId, pane } = await mount({ isMobile: true })
    const owner = document.createElement('div')
    owner.dataset.sessionPanelOwner = sessionId
    document.body.append(owner)
    await act(async () => {
      pane().setTab(ESessionPaneTab.Files)
      pane().setSheetOpen(true)
    })
    expect(active?.element()).toBe(owner)
    expect(await closeTab()).toBe(true)
    expect(pane().tab).toBe(ESessionPaneTab.Details)
    expect(pane().sheetOpen).toBe(true)
    expect(calls).toEqual([])
    expect(await closeTab()).toBe(true)
    expect(calls).toEqual(['deselect'])
  })

  it('scopes the target to the owning session sheet and never to an unrelated dialog', async () => {
    const { sessionId, pane } = await mount({ isMobile: true })
    const owner = document.createElement('div')
    owner.dataset.sessionPanelOwner = sessionId
    const dialog = document.createElement('div')
    dialog.setAttribute('aria-modal', 'true')
    document.body.append(owner, dialog)
    await act(async () => pane().setSheetOpen(true))
    expect(active?.element()).toBe(owner)
  })

  it('returns no scope while the narrow sheet has no owning element', async () => {
    const { pane } = await mount({ isMobile: true })
    await act(async () => pane().setSheetOpen(true))
    expect(active?.element()).toBeNull()
  })

  it('scopes to the document on desktop', async () => {
    await mount({ isMobile: false })
    expect(active?.element()).toBe(document.documentElement)
  })

  it('registers nothing while disabled and unregisters on unmount', async () => {
    const { pane } = await mount({ isMobile: false, enabled: false })
    expect(registrations).toHaveLength(0)
    expect(active).toBeUndefined()
    await act(async () => pane().setCollapsed(false))
    expect(registrations).toHaveLength(0)
  })

  it('unregisters the target when the session pane unmounts', async () => {
    const { pane } = await mount({ isMobile: false })
    expect(registrations).toHaveLength(1)
    await act(async () => pane().setCollapsed(false))
    expect(active).toBe(registrations[0])
    for (const root of roots) await act(async () => root.unmount())
    roots.clear()
    expect(active).toBeUndefined()
  })
})
