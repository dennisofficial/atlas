import type { ApiClient } from '@dltech/atlas-api-router'
import { ENotifyMoment } from '@dltech/atlas-core'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { mockAppShell, moves, PHONE, shellWorld } from '../../sessions/__tests__/app-shell-world'
import { NOTIFICATION_OPEN_ACTION } from '../action-identifiers'

type TResponse = {
  actionIdentifier: string
  notification: { request: { identifier: string; content: { data: unknown } } }
}

const responseListeners = new Set<(response: TResponse) => void>()
const tracked: unknown[] = []
let launchTap: TResponse | null = null

mock.module('expo-notifications', () => ({
  addNotificationResponseReceivedListener: (listener: (response: TResponse) => void) => {
    responseListeners.add(listener)
    return { remove: () => void responseListeners.delete(listener) }
  },
  getLastNotificationResponse: () => launchTap,
  getPresentedNotificationsAsync: async () => [],
  dismissNotificationAsync: async () => undefined,
  setNotificationCategoryAsync: async () => undefined,
  setNotificationHandler: () => undefined,
}))
mock.module('expo-linking', () => ({ getInitialURL: async () => null }))

const { mountShell } = await mockAppShell()
const { useIncomingSessions } = await import('../use-incoming-sessions')
const { EAuthState } = await import('../../auth/auth-reducer')
const { selectedSessionStore } = await import('../../sessions/selected-session')

const api = {
  notifications: { track: { mutate: async (input: unknown) => void tracked.push(input) } },
} as unknown as ApiClient

const responseOf = ({ id, sessionId }: { id: string; sessionId: string }): TResponse => ({
  actionIdentifier: NOTIFICATION_OPEN_ACTION,
  notification: {
    request: {
      identifier: id,
      content: { data: { sessionId, seq: 4, moment: ENotifyMoment.TurnFinished } },
    },
  },
})

const settle = async () =>
  act(async () => void (await new Promise<void>((done) => setTimeout(done, 5))))

const mountedRoots: (() => Promise<void>)[] = []

const signedInRoot = async () => {
  const { createRoot } = await import('react-dom/client')
  const Root = () => {
    useIncomingSessions({ state: EAuthState.SignedIn, api })
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Root />))
  mountedRoots.push(async () => act(async () => root.unmount()))
  await settle()
}

const shell = async () => {
  const app = await mountShell()
  mountedRoots.push(app.unmount)
  await settle()
  return app
}

const tap = async (args: { id: string; sessionId: string }) => {
  await act(async () => {
    for (const listener of responseListeners) listener(responseOf(args))
  })
  await settle()
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  shellWorld.size = PHONE
  shellWorld.pathname = '/sessions/ses_1'
  moves.length = 0
  tracked.length = 0
  launchTap = null
  selectedSessionStore().select('ses_1')
})
afterEach(async () => {
  for (const unmount of mountedRoots.splice(0)) await unmount()
})

describe('a tap on a push', () => {
  it('shows the transcript when the drawer covers that session', async () => {
    const app = await shell()
    await signedInRoot()
    await app.openDrawer()

    await tap({ id: 'n1', sessionId: 'ses_1' })

    expect(app.drawerOpen()).toBe(false)
    expect(moves).toEqual(['replace /sessions/ses_1'])
  })

  it('opens another session from another tab without stacking it', async () => {
    shellWorld.pathname = '/factory'
    await shell()
    await signedInRoot()

    await tap({ id: 'n1', sessionId: 'ses_2' })

    expect(moves).toEqual(['replace /sessions/ses_1', 'replace /sessions/ses_2'])
  })

  it('that started the app is kept until the app shell is there', async () => {
    launchTap = responseOf({ id: 'n1', sessionId: 'ses_1' })
    await signedInRoot()
    expect(moves).toEqual([])

    await shell()

    expect(moves).toEqual(['replace /sessions/ses_1'])
  })

  it('reports every response and opens once for one notification', async () => {
    await shell()
    await signedInRoot()

    await tap({ id: 'n1', sessionId: 'ses_1' })
    await tap({ id: 'n1', sessionId: 'ses_1' })

    expect(moves).toEqual(['replace /sessions/ses_1'])
    expect(tracked).toEqual([
      expect.objectContaining({ event: 'opened', sessionId: 'ses_1', seq: 4 }),
      expect.objectContaining({ event: 'opened', sessionId: 'ses_1', seq: 4 }),
    ])
  })
})
