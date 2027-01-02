import { describe, expect, it } from 'bun:test'
import { browserInputSchema, EBrowserAction, EBrowserPlace } from '@dltech/atlas-protocol/mac-link'

import { EMacRoute, type MacLink, type MacOpenArgs, type MacRouteArgs } from '../../mac-link/port'
import {
  BROWSER_MIN_OPEN_WAIT_MS,
  BROWSER_OPEN_WAIT_MS,
  BROWSER_RECONNECT_WAIT_MS,
  macBrowserControlOf,
} from '../mac-browser-control'
import { FakeChannel, macLinkOf, runArgs } from './mac-browser-control.fixture'

const answering = (): FakeChannel => {
  const channel: FakeChannel = new FakeChannel((message) =>
    channel.deliver({ jsonrpc: '2.0', id: message.id, result: { ok: true, message: 'Done' } }),
  )
  return channel
}

const actorOf = (link: MacLink, now?: () => number) =>
  macBrowserControlOf({ macLink: link, timeoutMs: 5, now }).of({
    sessionId: 'session-1',
    userId: 'user-1',
  })

describe('reaching the Mac', () => {
  const refused: readonly [string, Partial<MacLink>][] = [
    ['no Mac is connected', { route: async () => ({ kind: EMacRoute.Offline }) }],
    ['another Mac is connected', { route: async () => ({ kind: EMacRoute.Elsewhere }) }],
    [
      'the routes cannot be read',
      {
        route: async () => {
          throw new Error('redis is down')
        },
      },
    ],
    [
      'the Mac does not open the channel',
      {
        open: async () => {
          throw new Error('the Mac did not open the server in time')
        },
      },
    ],
    ['the session keeps moving', { bind: async () => false }],
  ]

  it.each(refused)('says the call never reached the Mac when %s', async (_name, link) => {
    const channel = answering()

    const result = await actorOf({ ...macLinkOf({ channel }), ...link }).run(runArgs())

    expect(result.ok).toBe(false)
    expect(result.unreached).toBe(true)
    expect(channel.sent).toHaveLength(0)
  })

  it('does not say so once the action was sent, whatever happens next', async () => {
    const silent = new FakeChannel()
    const closing: FakeChannel = new FakeChannel(() => closing.endFromMac('gone'))

    for (const channel of [silent, closing]) {
      const result = await actorOf(macLinkOf({ channel })).run(runArgs())

      expect(channel.sent).toHaveLength(1)
      expect(result.ok).toBe(false)
      expect(result.unreached).toBeUndefined()
    }
  })

  it('does not say so when the call was cancelled, so nothing runs elsewhere', async () => {
    const controller = new AbortController()
    const channel = answering()
    const link: MacLink = {
      ...macLinkOf({ channel }),
      open: async () => {
        controller.abort()
        throw new Error('closed')
      },
    }

    const result = await actorOf(link).run({ ...runArgs(), signal: controller.signal })

    expect(result.unreached).toBeUndefined()
    expect(channel.sent).toHaveLength(0)
  })

  it('spends one shorter budget on the route and the open when the caller has another place', async () => {
    let clock = 1_000
    const opened: MacOpenArgs[] = []
    const routed: MacRouteArgs[] = []
    const base = macLinkOf({ channel: answering(), opened, routed })
    const link: MacLink = {
      ...base,
      route: async (args) => {
        const route = await base.route(args)
        clock += 3_000
        return route
      },
    }

    await actorOf(link, () => clock).run({ ...runArgs(), reachWithinMs: 8_000 })

    expect(routed[0]?.wait.waitMs).toBe(8_000)
    expect(opened[0]?.waitMs).toBe(5_000)
  })

  it('still gives the open a moment when the Mac came back late in the budget', async () => {
    let clock = 1_000
    const opened: MacOpenArgs[] = []
    const base = macLinkOf({ channel: answering(), opened })
    const link: MacLink = {
      ...base,
      route: async (args) => {
        clock += 7_999
        return base.route(args)
      },
    }

    await actorOf(link, () => clock).run({ ...runArgs(), reachWithinMs: 8_000 })

    expect(opened[0]?.waitMs).toBe(BROWSER_MIN_OPEN_WAIT_MS)
  })

  it('keeps the full waits when there is no other place', async () => {
    const opened: MacOpenArgs[] = []
    const routed: MacRouteArgs[] = []

    await actorOf(macLinkOf({ channel: answering(), opened, routed })).run(runArgs())

    expect(routed[0]?.wait.waitMs).toBe(BROWSER_RECONNECT_WAIT_MS)
    expect(opened[0]?.waitMs).toBe(BROWSER_OPEN_WAIT_MS)
  })

  it('keeps place out of what the Mac reads, because older apps do not know it', async () => {
    const channel = answering()
    const input = browserInputSchema.parse({
      action: EBrowserAction.Open,
      url: 'https://example.com/',
      place: EBrowserPlace.Mac,
    })

    await actorOf(macLinkOf({ channel })).run({ ...runArgs(), input })

    expect(channel.sent[0]?.params).toEqual({
      sessionId: 'session-1',
      callId: 'call-1',
      input: { action: EBrowserAction.Open, url: 'https://example.com/' },
    })
  })
})
