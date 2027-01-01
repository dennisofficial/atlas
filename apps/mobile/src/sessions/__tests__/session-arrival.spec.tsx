import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createContext, type ReactNode } from 'react'

import { expoRouterMock, reactNativeMock } from '../../thread/__tests__/react-native-mock'
import type { TSessionsDrawerState } from '../sessions-drawer-state'

const PHONE = { width: 440, height: 956 }
const TABLET = { width: 1200, height: 800 }
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 }

const screen = { size: PHONE, pathname: '/routines' }
const moves: string[] = []
const mountedApps: (() => Promise<void>)[] = []

mock.module('react-native', () => ({
  ...reactNativeMock(),
  useWindowDimensions: () => screen.size,
}))
mock.module('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => NO_INSETS,
  SafeAreaInsetsContext: createContext(NO_INSETS),
  SafeAreaProvider: ({ children }: { children?: ReactNode }) => children,
  SafeAreaView: ({ children }: { children?: ReactNode }) => children,
}))
mock.module('expo-sqlite/kv-store', () => ({
  SQLiteStorage: class {
    getItemAsync = async () => null
    setItemAsync = async () => undefined
    removeItemAsync = async () => true
    getAllKeysAsync = async () => []
    clearAsync = async () => true
  },
}))
mock.module('expo-router', () => ({
  ...expoRouterMock(),
  usePathname: () => screen.pathname,
  router: {
    ...expoRouterMock().router,
    replace: (href: unknown) => void moves.push(`replace ${String(href)}`),
    dismissAll: () => void moves.push('dismiss all'),
  },
}))

const { SessionArrival } = await import('../session-arrival')
const { SessionsDrawerProvider, useSessionsDrawer } = await import('../sessions-drawer-state')
const { selectedSessionStore } = await import('../selected-session')
const { openSession } = await import('../../navigation/open-session')

const mounted = async () => {
  const { createRoot } = await import('react-dom/client')
  const drawer: TSessionsDrawerState = { open: false, setOpen: () => undefined }
  const Probe = () => {
    Object.assign(drawer, useSessionsDrawer())
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () =>
    root.render(
      <SessionsDrawerProvider>
        <SessionArrival />
        <Probe />
      </SessionsDrawerProvider>,
    ),
  )
  const unmount = async () => act(async () => root.unmount())
  mountedApps.push(unmount)
  return {
    drawerOpen: () => drawer.open,
    openDrawer: async () => act(async () => drawer.setOpen(true)),
    open: async (id: string) => act(async () => openSession(id)),
    unmount,
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  screen.size = PHONE
  screen.pathname = '/routines'
  moves.length = 0
  selectedSessionStore().select('ses_1')
})
afterEach(async () => {
  for (const unmount of mountedApps.splice(0)) await unmount()
})

describe('opening a session from another screen', () => {
  it('uncovers the transcript when the session is the one already selected', async () => {
    const app = await mounted()
    await app.openDrawer()
    expect(app.drawerOpen()).toBe(true)

    await app.open('ses_1')

    expect(app.drawerOpen()).toBe(false)
    expect(moves).toEqual(['replace /sessions/ses_1'])
  })

  it('switches to the sessions tab and then shows the asked session', async () => {
    const app = await mounted()

    await app.open('ses_2')

    expect(moves).toEqual(['replace /sessions/ses_1', 'replace /sessions/ses_2'])
  })

  it('goes back to the tabs first from a screen above them', async () => {
    screen.pathname = '/backlog/p1/3'
    const app = await mounted()

    await app.open('ses_2')

    expect(moves).toEqual(['dismiss all', 'replace /sessions/ses_1', 'replace /sessions/ses_2'])
  })

  it('leaves the sessions list that a wide screen always shows', async () => {
    screen.size = TABLET
    const app = await mounted()
    expect(app.drawerOpen()).toBe(true)

    await app.open('ses_1')

    expect(app.drawerOpen()).toBe(true)
  })

  it('does nothing once the app shell is gone', async () => {
    const app = await mounted()
    mountedApps.length = 0
    await app.unmount()

    await app.open('ses_2')

    expect(moves).toEqual([])
  })
})
