import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { statusFixture, viewModelFixture } from './fixture'
import { useSessionPane } from '../pane-state'
import type { SessionCloseShortcutArgs } from '../use-session-close-shortcut'
import { useSessionPaneWiring } from '../use-session-pane-wiring'

const realNavigation = { ...(await import('next/navigation')) }
const realApiClient = { ...(await import('@/lib/api-client')) }
const realSessionClose = { ...(await import('../use-session-close-shortcut')) }

const pushes: string[] = []
let captured: SessionCloseShortcutArgs | undefined

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: (href: string) => pushes.push(href) }),
}))

mock.module('@/lib/api-client', () => ({
  api: { sessions: { wakePod: { mutate: async () => ({ ok: true }) } } },
  cloudCall: (promise: Promise<unknown>) => promise,
}))

mock.module('../use-session-close-shortcut', () => ({
  useSessionCloseShortcut: (args: SessionCloseShortcutArgs) => {
    captured = args
  },
}))

const roots = new Set<Root>()

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Object.assign(window, { atlasDesktop: {} })
})

afterAll(async () => {
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
  mock.module('next/navigation', () => realNavigation)
  mock.module('@/lib/api-client', () => realApiClient)
  mock.module('../use-session-close-shortcut', () => realSessionClose)
})

beforeEach(() => {
  pushes.length = 0
  captured = undefined
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
})

function Probe(props: { sessionId: string }) {
  const pane = useSessionPane(props.sessionId)
  useSessionPaneWiring({
    sessionId: props.sessionId,
    title: 'Close context',
    startedAt: '2026-12-02T09:00:00.000Z',
    projectId: 'proj-close',
    model: viewModelFixture(),
    snapshot: { view: undefined, status: statusFixture, shells: {}, foldable: [], events: [] },
    mainThreadId: undefined,
    pane,
  })
  return null
}

describe('useSessionPaneWiring session close', () => {
  it('registers the session close for the desktop host and deselects through the threads route', async () => {
    const root = createRoot(document.createElement('div'))
    roots.add(root)
    await act(async () => root.render(<Probe sessionId="session-close-wiring" />))
    expect(captured?.enabled).toBe(true)
    expect(captured?.sessionId).toBe('session-close-wiring')
    expect(captured?.isMobile).toBe(false)
    expect(pushes).toEqual([])
    await act(async () => captured?.deselect())
    expect(pushes).toEqual(['/threads'])
  })
})
