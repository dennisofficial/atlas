import { describe, expect, it } from 'bun:test'
import type { BrowserResult } from '@dltech/atlas-protocol/mac-link'

import {
  EMacRoute,
  type MacLink,
  type MacOpenArgs,
  type MacRoute,
  type MacRouteArgs,
} from '../../mac-link/port'
import {
  BROWSER_INTERRUPTED_MESSAGE,
  BROWSER_OFFLINE_MESSAGE,
  BROWSER_RECONNECT_WAIT_MS,
  macBrowserControlOf,
} from '../mac-browser-control'
import { FakeChannel, macLinkOf, runArgs, settle } from './mac-browser-control.fixture'

const returningLink = (args: { channel: FakeChannel; opened: MacOpenArgs[] }) => {
  const routed: MacRouteArgs[] = []
  const back = Promise.withResolvers<boolean>()
  const link: MacLink = {
    ...macLinkOf(args),
    route: async (routeArgs): Promise<MacRoute> => {
      routed.push(routeArgs)
      return (await back.promise)
        ? { kind: EMacRoute.Ready, deviceId: 'mac-1', moved: false, seen: undefined }
        : { kind: EMacRoute.Offline }
    },
  }
  return { link, routed, settle: back.resolve }
}

const answering = (): FakeChannel => {
  const channel: FakeChannel = new FakeChannel((message) =>
    channel.deliver({
      jsonrpc: '2.0',
      id: message.id,
      result: { ok: true, message: 'Listed the tabs' } satisfies BrowserResult,
    }),
  )
  return channel
}

const actorOf = (link: MacLink) =>
  macBrowserControlOf({ macLink: link }).of({ sessionId: 'session-1', userId: 'user-1' })

describe('the Mac browser control after a link drop', () => {
  it('waits up to 15 s for the Mac and then sends the action once', async () => {
    const opened: MacOpenArgs[] = []
    const channel = answering()
    const { link, routed, settle: comeBack } = returningLink({ channel, opened })
    const run = runArgs()

    const pending = actorOf(link).run(run)
    await settle()
    expect(opened).toHaveLength(0)
    expect(channel.sent).toHaveLength(0)

    comeBack(true)

    expect(await pending).toEqual({ ok: true, message: 'Listed the tabs' })
    expect(routed.map((each) => each.wait)).toEqual([
      { waitMs: BROWSER_RECONNECT_WAIT_MS, signal: run.signal },
    ])
    expect(BROWSER_RECONNECT_WAIT_MS).toBe(15_000)
    expect(channel.sent).toHaveLength(1)
  })

  it('reports offline when the Mac does not come back', async () => {
    const opened: MacOpenArgs[] = []
    const channel = answering()
    const { link, settle: comeBack } = returningLink({ channel, opened })

    const pending = actorOf(link).run(runArgs())
    comeBack(false)

    expect(await pending).toEqual({ ok: false, message: BROWSER_OFFLINE_MESSAGE, unreached: true })
    expect(opened).toHaveLength(0)
  })

  it('sends nothing when the call is aborted during the wait', async () => {
    const opened: MacOpenArgs[] = []
    const channel = answering()
    const { link, settle: comeBack } = returningLink({ channel, opened })
    const controller = new AbortController()

    const pending = actorOf(link).run({ ...runArgs(), signal: controller.signal })
    await settle()
    controller.abort()
    comeBack(true)

    expect(await pending).toEqual({ ok: false, message: BROWSER_INTERRUPTED_MESSAGE })
    expect(opened).toHaveLength(0)
    expect(channel.sent).toHaveLength(0)
  })
})
