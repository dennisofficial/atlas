import { mock } from 'bun:test'
import { act, createContext, type ReactNode } from 'react'

import { expoRouterMock, reactNativeMock } from '../../thread/__tests__/react-native-mock'
import type { TSessionsDrawerState } from '../sessions-drawer-state'

export const PHONE = { width: 440, height: 956 }
export const TABLET = { width: 1200, height: 800 }
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 }

export const shellWorld = { size: PHONE, pathname: '/routines' }
export const moves: string[] = []

export const mockAppShell = async () => {
  mock.module('react-native', () => ({
    ...reactNativeMock(),
    useWindowDimensions: () => shellWorld.size,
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
    usePathname: () => shellWorld.pathname,
    router: {
      ...expoRouterMock().router,
      replace: (href: unknown) => void moves.push(`replace ${String(href)}`),
      dismissTo: (href: unknown) => void moves.push(`pop to ${String(href)}`),
    },
  }))

  const { SessionArrival } = await import('../session-arrival')
  const { SessionsDrawerProvider, useSessionsDrawer } = await import('../sessions-drawer-state')

  const mountShell = async () => {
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
    return {
      drawerOpen: () => drawer.open,
      openDrawer: async () => act(async () => drawer.setOpen(true)),
      unmount: async () => act(async () => root.unmount()),
    }
  }

  return { mountShell }
}
