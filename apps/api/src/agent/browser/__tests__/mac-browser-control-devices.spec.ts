import { describe, expect, it } from 'bun:test'
import {
  EBrowserAction,
  type BrowserInput,
  type BrowserResult,
} from '@dltech/atlas-protocol/mac-link'

import {
  EMacRoute,
  type MacBindArgs,
  type MacOpenArgs,
  type MacRoute,
  type MacRouteArgs,
} from '../../mac-link/port'
import { browserFaultOf, EBrowserFault } from '../browser-fault'
import {
  BROWSER_ELSEWHERE_MESSAGE,
  BROWSER_MOVED_NOTICE,
  macBrowserControlOf,
} from '../mac-browser-control'
import { FakeChannel, macLinkOf, runArgs } from './mac-browser-control.fixture'

const answering = (result: BrowserResult = { ok: true, message: 'Done' }): FakeChannel => {
  const channel: FakeChannel = new FakeChannel((message) =>
    channel.deliver({ jsonrpc: '2.0', id: message.id, result }),
  )
  return channel
}

const ran = async ({
  input = { action: EBrowserAction.Tabs },
  route,
  channel = answering(),
}: {
  input?: BrowserInput
  route?: MacRoute
  channel?: FakeChannel | undefined
}) => {
  const opened: MacOpenArgs[] = []
  const routed: MacRouteArgs[] = []
  const pinned: MacBindArgs[] = []
  const link = macLinkOf({
    channel,
    opened,
    routed,
    pinned,
    ...(route === undefined ? {} : { route }),
  })
  const actor = macBrowserControlOf({ macLink: link }).of({
    sessionId: 'session-1',
    userId: 'user-1',
  })
  return { result: await actor.run({ ...runArgs(), input }), opened, routed, pinned }
}

const OPEN: BrowserInput = { action: EBrowserAction.Open, url: 'https://example.com/' }

describe('choosing the Mac for a browser call', () => {
  it('asks for the Mac of this session and opens the pane on that Mac', async () => {
    const { routed, opened, pinned } = await ran({
      route: { kind: EMacRoute.Ready, deviceId: 'mac-2', moved: false, seen: undefined },
    })

    expect(routed[0]).toMatchObject({ userId: 'user-1', sessionId: 'session-1' })
    expect(opened[0]?.deviceId).toBe('mac-2')
    expect(pinned).toEqual([
      { userId: 'user-1', sessionId: 'session-1', deviceId: 'mac-2', seen: undefined },
    ])
  })

  it('lets only an open with a url start fresh on another Mac', async () => {
    const may = async (input: BrowserInput) => (await ran({ input })).routed[0]?.mayMove

    expect(await may(OPEN)).toBe(true)
    expect(await may({ action: EBrowserAction.Tabs })).toBe(false)
    expect(await may({ action: EBrowserAction.Click, tabId: 't1', ref: 'e1' })).toBe(false)
    expect(await may({ action: EBrowserAction.Navigate, tabId: 't1', url: 'https://a.co/' })).toBe(
      false,
    )
  })

  it('runs nothing when the tabs are on a Mac that is away', async () => {
    const { result, opened, pinned } = await ran({ route: { kind: EMacRoute.Elsewhere } })

    expect(result).toEqual({ ok: false, message: BROWSER_ELSEWHERE_MESSAGE, unreached: true })
    expect(opened).toHaveLength(0)
    expect(pinned).toHaveLength(0)
    expect(browserFaultOf(BROWSER_ELSEWHERE_MESSAGE)).toBe(EBrowserFault.Offline)
  })

  it('says so when a call moved to a different Mac', async () => {
    const { result } = await ran({
      input: OPEN,
      route: { kind: EMacRoute.Ready, deviceId: 'mac-2', moved: true, seen: undefined },
    })

    expect(result).toEqual({ ok: true, message: 'Done', notice: BROWSER_MOVED_NOTICE })
  })

  it('says so when the call that moved failed in the pane', async () => {
    const { result } = await ran({
      input: OPEN,
      route: { kind: EMacRoute.Ready, deviceId: 'mac-2', moved: true, seen: undefined },
      channel: answering({ ok: false, message: 'The page could not be loaded' }),
    })

    expect(result.notice).toBe(BROWSER_MOVED_NOTICE)
  })

  it('does not keep a Mac that could not open the pane', async () => {
    const opened: MacOpenArgs[] = []
    const pinned: MacBindArgs[] = []
    const actor = macBrowserControlOf({ macLink: macLinkOf({ opened, pinned }) }).of({
      sessionId: 'session-1',
      userId: 'user-1',
    })

    await actor.run(runArgs())

    expect(opened).toHaveLength(1)
    expect(pinned).toHaveLength(0)
  })
})
