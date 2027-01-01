import { describe, expect, test } from 'bun:test'
import {
  macLinkChannel,
  macLinkPresenceKey,
  macRelayFrameSchema,
  type JsonRpcMessage,
  type MacClientFrame,
  type MacHostFrame,
  type MacRelayFrame,
} from '@dltech/atlas-protocol/mac-link'

import { fakeRedisHub } from './__tests__/fake-redis-hub.fixture'
import { MacOfflineError } from './port'
import { MacLinkRegistry, type MacSocket } from './registry'
import { createMacLinkRelay } from './relay'

const INSTANCE = 'i1'

const staleTimers = {
  setTimeout: (() => 0) as unknown as typeof setTimeout,
  clearTimeout: (() => undefined) as unknown as typeof clearTimeout,
}

const linkOf = (
  timers: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout } = staleTimers,
  now: () => number = () => 0,
) => {
  const hub = fakeRedisHub()
  const relay = createMacLinkRelay({
    url: 'redis://unused',
    instanceId: INSTANCE,
    clients: { publisher: hub.client(), subscriber: hub.client() },
  })
  const wire = hub.client()
  const published: MacRelayFrame[] = []
  wire.on('message', (_channel, raw) => {
    const frame = macRelayFrameSchema.parse(JSON.parse(raw as string))
    if (frame.origin === INSTANCE) published.push(frame)
  })
  void wire.subscribe(macLinkChannel('u1'))
  return {
    wire,
    published,
    registry: new MacLinkRegistry({ relay, instanceId: INSTANCE, timers, now }),
    presence: async (): Promise<unknown> =>
      JSON.parse((await wire.get(macLinkPresenceKey('u1'))) ?? 'null'),
    deliver: async (frame: MacRelayFrame): Promise<void> => {
      await wire.publish(macLinkChannel('u1'), JSON.stringify(frame))
      await Bun.sleep(0)
    },
  }
}

const fakeSocket = () => {
  const sent: MacHostFrame[] = []
  const closes: { code: number; reason: string }[] = []
  const socket: MacSocket = {
    send: (frame) => sent.push(frame),
    close: (code, reason) => closes.push({ code, reason }),
  }
  return { socket, sent, closes }
}

const openArgsOf = (waitMs = 0) => ({
  userId: 'u1',
  server: { name: 'paper', transport: { kind: 'stdio' as const, command: 'paper' } },
  waitMs,
})

const answer = (registry: MacLinkRegistry, frame: MacClientFrame) =>
  registry.handleSocketFrame({ userId: 'u1', deviceId: 'mac-1', frame })

const openingOnMac = async () => {
  const link = linkOf()
  const mac = fakeSocket()
  await link.registry.attach({ userId: 'u1', deviceId: 'mac-1', socket: mac.socket })
  const opening = link.registry.open(openArgsOf())
  await Bun.sleep(0)
  const open = mac.sent.at(-1)
  const channelId = open?.type === 'open' ? open.channelId : ''
  expect(open?.type).toBe('open')
  return { ...link, ...mac, opening, channelId }
}

const openedOnMac = async () => {
  const pending = await openingOnMac()
  await answer(pending.registry, { type: 'opened', channelId: pending.channelId })
  return { ...pending, channel: await pending.opening }
}

describe('MacLinkRegistry', () => {
  test('attach claims presence, listens and answers ready', async () => {
    const link = linkOf()
    const { socket, sent } = fakeSocket()

    await link.registry.attach({ userId: 'u1', deviceId: 'mac-1', socket })

    expect(await link.presence()).toMatchObject({ instanceId: INSTANCE, deviceId: 'mac-1' })
    expect(sent).toEqual([{ type: 'ready', deviceId: 'mac-1' }])
    expect(await link.registry.online('u1')).toBe(true)
  })

  test('opens a channel when the Mac answers opened', async () => {
    const { channel } = await openedOnMac()

    expect(channel).toBeDefined()
  })

  test('routes rpc in both directions on an open channel', async () => {
    const { registry, sent, channel, channelId } = await openedOnMac()

    const received: JsonRpcMessage[] = []
    channel.onMessage((message) => received.push(message))
    await answer(registry, {
      type: 'rpc',
      channelId,
      message: { jsonrpc: '2.0', id: 1, result: { tools: [] } },
    })
    expect(received).toEqual([{ jsonrpc: '2.0', id: 1, result: { tools: [] } }])

    channel.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    await Bun.sleep(0)
    expect(sent.at(-1)).toEqual({
      type: 'rpc',
      channelId,
      message: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    })
  })

  test('fires onClosed when the Mac closes the channel', async () => {
    const { registry, channel, channelId } = await openedOnMac()

    const reasons: string[] = []
    channel.onClosed((reason) => reasons.push(reason))
    await answer(registry, { type: 'closed', channelId, reason: 'spawn failed' })

    expect(reasons).toEqual(['spawn failed'])
  })

  test('rejects the open when the Mac answers open-failed', async () => {
    const { registry, opening, channelId } = await openingOnMac()
    const failure = opening.catch((error: unknown) => error)

    await answer(registry, { type: 'open-failed', channelId, reason: 'no such binary' })

    expect(String(await failure)).toContain('no such binary')
  })

  test('the same Mac attaching again closes its first socket with 4409', async () => {
    const link = linkOf()
    const first = fakeSocket()
    const second = fakeSocket()

    await link.registry.attach({ userId: 'u1', deviceId: 'mac-1', socket: first.socket })
    await link.registry.attach({ userId: 'u1', deviceId: 'mac-1', socket: second.socket })

    expect(first.closes).toEqual([{ code: 4409, reason: 'replaced' }])
    expect(second.sent).toEqual([{ type: 'ready', deviceId: 'mac-1' }])
    expect(await link.presence()).toMatchObject({ instanceId: INSTANCE, deviceId: 'mac-1' })
  })

  test('detach closes every open channel of that Mac', async () => {
    const { registry, socket, channel } = await openedOnMac()
    const reasons: string[] = []
    channel.onClosed((reason) => reasons.push(reason))

    await registry.detach({ userId: 'u1', socket })

    expect(reasons).toEqual(['mac-disconnected'])
    expect(await registry.online('u1')).toBe(false)
  })

  test('detach ignores a socket that is no longer the holder', async () => {
    const { registry } = linkOf()
    const { socket } = fakeSocket()
    await registry.attach({ userId: 'u1', deviceId: 'mac-1', socket })

    await registry.detach({ userId: 'u1', socket: fakeSocket().socket })

    expect(await registry.online('u1')).toBe(true)
  })

  test('open rejects MacOfflineError once waitMs elapses without presence', async () => {
    let time = 0
    const timers = {
      setTimeout: ((fn: () => void, ms: number) => {
        time += ms
        fn()
        return 0
      }) as unknown as typeof setTimeout,
      clearTimeout: (() => undefined) as unknown as typeof clearTimeout,
    }
    const { registry } = linkOf(timers, () => time)

    const failure = await registry.open(openArgsOf(1000)).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(MacOfflineError)
    expect((failure as MacOfflineError).waitedMs).toBe(1000)
  })

  test('an offline open with no wait rejects at once', async () => {
    const { registry } = linkOf()

    expect(registry.open(openArgsOf(0))).rejects.toBeInstanceOf(MacOfflineError)
  })

  test('publishes to the owning instance when the socket lives elsewhere', async () => {
    const link = linkOf()
    await link.wire.set(
      macLinkPresenceKey('u1'),
      JSON.stringify({ instanceId: 'i2', deviceId: 'mac-9' }),
      'EX',
      60,
    )

    const opening = link.registry.open(openArgsOf())
    await Bun.sleep(0)

    const relayed = link.published[0]
    expect(relayed?.target).toBe('i2')
    expect(relayed?.frame.type).toBe('open')
    const channelId = relayed?.frame.type === 'open' ? relayed.frame.channelId : ''

    await link.deliver({ origin: 'i2', target: INSTANCE, frame: { type: 'opened', channelId } })
    expect(await opening).toBeDefined()
  })

  test('ignores a relayed frame addressed to another instance', async () => {
    const link = linkOf()
    const { socket, sent } = fakeSocket()
    await link.registry.attach({ userId: 'u1', deviceId: 'mac-1', socket })
    sent.length = 0

    await link.deliver({
      origin: 'i3',
      target: 'i9',
      frame: {
        type: 'open',
        channelId: 'c1',
        server: { name: 'x', transport: { kind: 'stdio', command: 'x' } },
      },
    })

    expect(sent).toEqual([])
  })

  test('relays a Mac reply up to the instance that owns the channel', async () => {
    const link = linkOf()
    const { socket } = fakeSocket()
    await link.registry.attach({ userId: 'u1', deviceId: 'mac-1', socket })

    await link.deliver({
      origin: 'i2',
      target: INSTANCE,
      frame: {
        type: 'open',
        channelId: 'c9',
        server: { name: 'x', transport: { kind: 'stdio', command: 'x' } },
      },
    })
    await answer(link.registry, { type: 'opened', channelId: 'c9' })

    expect(link.published.at(-1)).toEqual({
      origin: INSTANCE,
      target: 'i2',
      frame: { type: 'opened', channelId: 'c9' },
    })
  })
})
