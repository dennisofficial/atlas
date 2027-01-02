import { memorySessionLog } from '@dltech/atlas-client/stream'
import { ESessionStatus } from '@dltech/atlas-core'
import type { StreamSessionRow } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { mockAppShell, moves, PHONE, shellWorld } from '../../sessions/__tests__/app-shell-world'
import { uiNativeMock } from '../../thread/__tests__/react-native-mock'

let rows: readonly StreamSessionRow[] = []
const listeners = new Set<() => void>()

const api = { notifications: { track: { mutate: async () => undefined } } }

mock.module('@dltech/atlas-ui-native', uiNativeMock)
mock.module('expo-notifications', () => ({
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
  getLastNotificationResponse: () => null,
  getPresentedNotificationsAsync: async () => [],
  dismissNotificationAsync: async () => undefined,
  setNotificationCategoryAsync: async () => undefined,
  setNotificationHandler: () => undefined,
}))
mock.module('../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))
const settings = { read: () => true }
mock.module('../../settings/settings-provider', () => ({ useSettings: () => settings }))
mock.module('../../thread/session/session-stream', () => ({
  sessionLog: () => memorySessionLog(),
  sessionStream: () => ({
    followSessions: () => ({
      getSnapshot: () => rows,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => void listeners.delete(listener)
      },
      close: () => listeners.clear(),
    }),
  }),
}))

const { mountShell } = await mockAppShell()
const { InAppNoticesProvider } = await import('../in-app-notices-provider')
const { selectedSessionStore } = await import('../../sessions/selected-session')

const rowOf = (status: ESessionStatus): StreamSessionRow =>
  ({
    sessionId: 'ses_1',
    title: 'Dependency bumps',
    status: { state: status },
    headSeq: 5,
    readSeq: 0,
  }) as unknown as StreamSessionRow

const become = async (status: ESessionStatus) =>
  act(async () => {
    rows = [rowOf(status)]
    for (const listener of listeners) listener()
  })

const mountedApps: (() => Promise<void>)[] = []

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  rows = []
  listeners.clear()
  shellWorld.size = PHONE
  shellWorld.pathname = '/routines'
  moves.length = 0
  selectedSessionStore().select('ses_1')
})
afterEach(async () => {
  for (const unmount of mountedApps.splice(0)) await unmount()
})

describe('a tap on the in-app banner', () => {
  it('shows the transcript when the drawer covers that session', async () => {
    const { createRoot } = await import('react-dom/client')
    const app = await mountShell()
    const host = document.createElement('div')
    const root = createRoot(host)
    await act(async () => root.render(<InAppNoticesProvider>{null}</InAppNoticesProvider>))
    mountedApps.push(app.unmount, async () => act(async () => root.unmount()))
    await become(ESessionStatus.Thinking)
    await become(ESessionStatus.WaitingForOperator)
    await app.openDrawer()
    const banner = host.querySelector<HTMLButtonElement>('button[aria-label^="Dependency bumps"]')
    expect(banner).not.toBeNull()

    await act(async () => banner?.click())

    expect(app.drawerOpen()).toBe(false)
    expect(moves).toEqual(['replace /sessions', 'pop to /sessions/ses_1'])
    expect(host.querySelector('button')).toBeNull()
  })
})
