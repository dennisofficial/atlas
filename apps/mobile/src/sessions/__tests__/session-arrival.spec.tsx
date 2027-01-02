import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { mockAppShell, moves, PHONE, shellWorld, TABLET } from './app-shell-world'

const { mountShell } = await mockAppShell()
const { selectedSessionStore } = await import('../selected-session')
const { openSession } = await import('../../navigation/open-session')
const { redirectSystemPath } = await import('../../navigation/native-intent')

const mountedApps: (() => Promise<void>)[] = []

const mounted = async () => {
  const shell = await mountShell()
  mountedApps.push(shell.unmount)
  return { ...shell, open: async (id: string) => act(async () => openSession(id)) }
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
  shellWorld.pathname = '/routines'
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
    expect(moves).toEqual(['replace /sessions', 'pop to /sessions/ses_1'])
  })

  it('uncovers the selected session for a warm link to it', async () => {
    shellWorld.pathname = '/sessions/ses_1'
    const app = await mounted()
    await app.openDrawer()

    await act(async () => {
      redirectSystemPath({ path: 'atlas://sessions/ses_1', initial: false })
      await new Promise<void>((done) => setTimeout(done, 5))
    })

    expect(app.drawerOpen()).toBe(false)
    expect(moves).toEqual(['pop to /sessions/ses_1'])
  })

  it('switches to the sessions tab and then shows the asked session', async () => {
    const app = await mounted()

    await app.open('ses_2')

    expect(moves).toEqual([
      'replace /sessions',
      'pop to /sessions/ses_1',
      'replace /sessions/ses_2',
    ])
  })

  it('goes back to the tabs first from a screen above them', async () => {
    shellWorld.pathname = '/backlog/p1/3'
    const app = await mounted()

    await app.open('ses_2')

    expect(moves).toEqual(['pop to /sessions', 'pop to /sessions/ses_1', 'replace /sessions/ses_2'])
  })

  it('leaves the sessions list that a wide screen always shows', async () => {
    shellWorld.size = TABLET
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
