import { describe, expect, test } from 'bun:test'
import type { MacRelayFrame } from '@dltech/atlas-protocol/mac-link'

import { createMacLinkRelay } from './relay'
import type { MacRelayRedis } from './redis-port'
import { runFakeScript, type FakeKeys } from './__tests__/fake-redis-scripts.fixture'

type Handler = (...args: never[]) => void

const fakeRedis = (): {
  client: MacRelayRedis
  store: Map<string, { value: string; ttlSeconds: number }>
  subscriptions: Set<string>
  published: { channel: string; message: string }[]
  emit: (event: string, ...args: unknown[]) => void
} => {
  const store = new Map<string, { value: string; ttlSeconds: number }>()
  const sets = new Map<string, Set<string>>()
  const subscriptions = new Set<string>()
  const published: { channel: string; message: string }[] = []
  const handlers = new Map<string, Handler[]>()
  const emit = (event: string, ...args: unknown[]): void => {
    for (const handler of handlers.get(event) ?? []) {
      ;(handler as (...inner: unknown[]) => void)(...args)
    }
  }
  const keys: FakeKeys = {
    read: (key) => store.get(key)?.value ?? null,
    write: (key, value, ttlSeconds) => {
      store.set(key, { value, ttlSeconds })
    },
    remove: (key) => {
      store.delete(key)
    },
    addMember: (key, value) => {
      sets.set(key, (sets.get(key) ?? new Set()).add(value))
    },
  }
  const client: MacRelayRedis = {
    get: async (key) => keys.read(key),
    set: async (key, value, _mode, ttlSeconds) => {
      keys.write(key, value, ttlSeconds)
      return 'OK'
    },
    eval: async (script, numKeys, ...keysThenArgs) =>
      runFakeScript({
        redis: keys,
        script,
        keys: keysThenArgs.slice(0, numKeys).map(String),
        argv: keysThenArgs.slice(numKeys).map(String),
      }),
    smembers: async (key) => [...(sets.get(key) ?? [])],
    publish: async (channel, message) => {
      published.push({ channel, message })
      return 0
    },
    subscribe: async (...channels) => {
      for (const channel of channels) subscriptions.add(channel)
      return channels.length
    },
    unsubscribe: async (...channels) => {
      for (const channel of channels) subscriptions.delete(channel)
      return channels.length
    },
    on: (event, listener) => {
      handlers.set(event, [...(handlers.get(event) ?? []), listener])
      return client
    },
    quit: async () => 'OK',
    disconnect: () => undefined,
  }
  return { client, store, subscriptions, published, emit }
}

const relayOf = (client: MacRelayRedis, instanceId: string) =>
  createMacLinkRelay({
    url: 'redis://unused',
    instanceId,
    clients: { publisher: client, subscriber: client },
  })

const openFrame = (channelId: string): MacRelayFrame => ({
  origin: 'other',
  target: 'me',
  frame: {
    type: 'open',
    channelId,
    server: { name: 'paper', transport: { kind: 'stdio', command: 'paper' } },
  },
})

const claimOf = (instanceId: string) => ({
  userId: 'u1',
  deviceId: 'mac-1',
  instanceId,
  connectedAt: 5,
})

const held = async (relay: ReturnType<typeof relayOf>) =>
  (await relay.devices('u1')).map((device) => device.instanceId)

describe('createMacLinkRelay', () => {
  test('claims the device and the old presence key with the shared ttl', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')

    const epoch = await relay.claim(claimOf('i1'))

    expect(redis.store.get('atlas:mac-link:presence:u1')).toEqual({
      value: JSON.stringify({ instanceId: 'i1', deviceId: 'mac-1', epoch }),
      ttlSeconds: 60,
    })
    expect(await relay.devices('u1')).toEqual([
      { instanceId: 'i1', deviceId: 'mac-1', connectedAt: 5, activeAt: undefined, legacy: false },
    ])
  })

  test('reports no device for a missing or malformed value', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')

    expect(await relay.devices('u1')).toEqual([])

    redis.store.set('atlas:mac-link:presence:u1', { value: 'not json', ttlSeconds: 60 })
    expect(await relay.devices('u1')).toEqual([])
  })

  test('releases a device only for the connection that claimed it', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')
    const epoch = await relay.claim(claimOf('i1'))

    await relay.release({ userId: 'u1', deviceId: 'mac-1', instanceId: 'i2', epoch })
    await relay.release({ userId: 'u1', deviceId: 'mac-1', instanceId: 'i1', epoch: epoch - 1 })
    expect(await held(relay)).toEqual(['i1'])

    await relay.release({ userId: 'u1', deviceId: 'mac-1', instanceId: 'i1', epoch })
    expect(await held(relay)).toEqual([])
  })

  test('publishes on the per-user frame channel', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')
    const frame = openFrame('c1')

    await relay.publish('u1', frame)

    expect(redis.published).toEqual([
      { channel: 'atlas:mac-link:frames:u1', message: JSON.stringify(frame) },
    ])
  })

  test('drops a frame whose origin is this instance and delivers the rest', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')
    const seen: MacRelayFrame[] = []
    await relay.listen('u1', (frame) => seen.push(frame))

    expect([...redis.subscriptions]).toEqual(['atlas:mac-link:frames:u1'])

    const own = { ...openFrame('own'), origin: 'i1' }
    redis.emit('message', 'atlas:mac-link:frames:u1', JSON.stringify(own))
    const foreign = { ...openFrame('foreign'), origin: 'i2' }
    redis.emit('message', 'atlas:mac-link:frames:u1', JSON.stringify(foreign))

    expect(seen).toEqual([foreign])
  })

  test('drops a malformed frame', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')
    const seen: MacRelayFrame[] = []
    await relay.listen('u1', (frame) => seen.push(frame))

    redis.emit('message', 'atlas:mac-link:frames:u1', '{"origin":"i2"}')

    expect(seen).toEqual([])
  })

  test('drops the redis subscription when the last listener leaves', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')
    const first = await relay.listen('u1', () => undefined)
    const second = await relay.listen('u1', () => undefined)

    await first()
    expect([...redis.subscriptions]).toEqual(['atlas:mac-link:frames:u1'])

    await second()
    expect([...redis.subscriptions]).toEqual([])
  })

  test('resubscribes every listened channel after a reconnect', async () => {
    const redis = fakeRedis()
    const relay = relayOf(redis.client, 'i1')
    await relay.listen('u1', () => undefined)
    await relay.listen('u2', () => undefined)
    redis.subscriptions.clear()

    redis.emit('ready')

    expect([...redis.subscriptions].sort()).toEqual([
      'atlas:mac-link:frames:u1',
      'atlas:mac-link:frames:u2',
    ])
  })
})
