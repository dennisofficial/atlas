import { describe, expect, test } from 'bun:test'
import {
  MAC_LINK_RECENT_TTL_SECONDS,
  macLinkSeenKey,
  type MacHostFrame,
} from '@dltech/atlas-protocol/mac-link'

import { MacLinkRegistry, type MacSocket } from '../registry'
import { createMacLinkRelay } from '../relay'
import { fakeRedisHub } from './fake-redis-hub.fixture'

const hostOf = (args: { hub: ReturnType<typeof fakeRedisHub>; instanceId: string }) => {
  const relay = createMacLinkRelay({
    url: 'redis://unused',
    instanceId: args.instanceId,
    clients: { publisher: args.hub.client(), subscriber: args.hub.client() },
  })
  return new MacLinkRegistry({ relay, instanceId: args.instanceId })
}

const macOn = (host: MacLinkRegistry) => {
  const sent: MacHostFrame[] = []
  const socket: MacSocket = {
    send: (frame) => {
      sent.push(frame)
      if (frame.type === 'open')
        void host.handleSocketFrame('u1', { type: 'opened', channelId: frame.channelId })
    },
    close: () => undefined,
  }
  return {
    sent,
    socket,
    connect: () => host.attach({ userId: 'u1', deviceId: 'mac-1', socket }),
    drop: () => host.detach('u1', socket),
  }
}

const setup = () => {
  const hub = fakeRedisHub()
  const holder = hostOf({ hub, instanceId: 'a' })
  const caller = hostOf({ hub, instanceId: 'b' })
  return { hub, holder, caller, mac: macOn(holder) }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

const waitOf = (waitMs: number, signal = new AbortController().signal) => ({ waitMs, signal })

const tracked = (pending: Promise<boolean>) => {
  const state: { answer?: boolean } = {}
  void pending.then((answer) => {
    state.answer = answer
  })
  return state
}

describe('waiting for a Mac whose link just dropped', () => {
  test('a Mac that returns is found from the other instance and can be opened', async () => {
    const { caller, mac } = setup()
    await mac.connect()
    await mac.drop()

    const pending = caller.online('u1', waitOf(5_000))
    const state = tracked(pending)
    await settle()
    expect(state.answer).toBeUndefined()

    await mac.connect()

    expect(await pending).toBe(true)
    const channel = await caller.open({
      userId: 'u1',
      server: { name: 'paper', transport: { kind: 'stdio', command: 'paper' } },
      waitMs: 0,
    })
    expect(channel).toBeDefined()
    expect(mac.sent.filter((frame) => frame.type === 'open')).toHaveLength(1)
  })

  test('gives up after the wait when it stays away', async () => {
    const { hub, caller, mac } = setup()
    await mac.connect()
    await mac.drop()

    expect(await caller.online('u1', waitOf(20))).toBe(false)
    expect([...hub.subscriptions()]).toEqual([])
  })

  test('answers at once for a Mac that never connected', async () => {
    const { hub, caller } = setup()
    const startedAt = Date.now()

    expect(await caller.online('u1', waitOf(60_000))).toBe(false)
    expect(Date.now() - startedAt).toBeLessThan(1_000)
    expect([...hub.subscriptions()]).toEqual([])
  })

  test('answers at once for a Mac that has been gone for longer', async () => {
    const { hub, caller, mac } = setup()
    await mac.connect()
    await mac.drop()
    hub.expire(macLinkSeenKey('u1'))
    const startedAt = Date.now()

    expect(await caller.online('u1', waitOf(60_000))).toBe(false)
    expect(Date.now() - startedAt).toBeLessThan(1_000)
  })

  test('answers at once when the caller does not ask to wait', async () => {
    const { caller, mac } = setup()
    await mac.connect()
    await mac.drop()

    expect(await caller.online('u1')).toBe(false)
  })

  test('stops waiting when the call is aborted', async () => {
    const { hub, caller, mac } = setup()
    await mac.connect()
    await mac.drop()
    const controller = new AbortController()

    const pending = caller.online('u1', waitOf(60_000, controller.signal))
    await settle()
    controller.abort()

    expect(await pending).toBe(false)
    expect([...hub.subscriptions()]).toEqual([])
  })

  test('remembers a connected Mac for two minutes, renewed by each pong', async () => {
    const { hub, holder, mac } = setup()
    await mac.connect()
    expect(MAC_LINK_RECENT_TTL_SECONDS).toBe(120)
    expect(hub.ttlOf(macLinkSeenKey('u1'))).toBe(MAC_LINK_RECENT_TTL_SECONDS)

    hub.expire(macLinkSeenKey('u1'))
    await holder.touch('u1')

    expect(hub.ttlOf(macLinkSeenKey('u1'))).toBe(MAC_LINK_RECENT_TTL_SECONDS)
  })
})
