import type { ApiClient } from '@dltech/atlas-api-router'
import { ENotifyMoment } from '@dltech/atlas-core'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import type { EAuthState as TAuthState } from '../../auth/auth-reducer'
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

type TRootProps = { state: TAuthState; api: ApiClient | undefined }

const mountedRoot = async (first: TRootProps) => {
  const { createRoot } = await import('react-dom/client')
  const Root = (props: TRootProps) => {
    useIncomingSessions(props)
    return null
  }
  const root = createRoot(document.createElement('div'))
  const render = async (props: TRootProps) => {
    await act(async () => root.render(<Root {...props} />))
    await settle()
  }
  await render(first)
  mountedRoots.push(async () => act(async () => root.unmount()))
  return { render }
}

const signedInRoot = async () => mountedRoot({ state: EAuthState.SignedIn, api })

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
    expect(moves).toEqual(['pop to /sessions/ses_1'])
  })

  it('opens another session from another tab without stacking it', async () => {
    shellWorld.pathname = '/factory'
    await shell()
    await signedInRoot()

    await tap({ id: 'n1', sessionId: 'ses_2' })

    expect(moves).toEqual([
      'replace /sessions',
      'pop to /sessions/ses_1',
      'replace /sessions/ses_2',
    ])
  })

  it('that started the app is kept until the app shell is there', async () => {
    launchTap = responseOf({ id: 'n1', sessionId: 'ses_1' })
    await signedInRoot()
    expect(moves).toEqual([])

    await shell()

    expect(moves).toEqual(['pop to /sessions/ses_1'])
  })

  it('opens the latest of the pushes tapped before the sign-in settled', async () => {
    await shell()
    const root = await mountedRoot({ state: EAuthState.Loading, api })
    await tap({ id: 'n1', sessionId: 'ses_2' })
    await tap({ id: 'n2', sessionId: 'ses_3' })
    expect(moves).toEqual([])

    await root.render({ state: EAuthState.SignedIn, api })

    expect(moves).toEqual(['pop to /sessions/ses_1', 'replace /sessions/ses_3'])
  })

  it('that started the app is not opened again after signing out and in', async () => {
    launchTap = responseOf({ id: 'n1', sessionId: 'ses_1' })
    await shell()
    const root = await signedInRoot()
    expect(moves).toEqual(['pop to /sessions/ses_1'])
    moves.length = 0

    await root.render({ state: EAuthState.SignedOut, api: undefined })
    await root.render({ state: EAuthState.SignedIn, api: { ...api } })

    expect(moves).toEqual([])
  })

  it('reports every response and opens once for one notification', async () => {
    await shell()
    await signedInRoot()

    await tap({ id: 'n1', sessionId: 'ses_1' })
    await tap({ id: 'n1', sessionId: 'ses_1' })

    expect(moves).toEqual(['pop to /sessions/ses_1'])
    expect(tracked).toEqual([
      expect.objectContaining({ event: 'opened', sessionId: 'ses_1', seq: 4 }),
      expect.objectContaining({ event: 'opened', sessionId: 'ses_1', seq: 4 }),
    ])
  })
})
