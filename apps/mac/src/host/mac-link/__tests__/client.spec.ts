import { describe, expect, test } from 'bun:test'
import {
  MAC_LINK_SILENCE_LIMIT_MS,
  type MacClientFrame,
  type MacHostFrame,
} from '@dltech/atlas-protocol/mac-link'

import { ACTIVITY_FRESH_MS } from '../activity'
import { BACKOFF_BASE_MS, createMacLinkClient, type MacFrameSink } from '../client'

type FakeSocket = {
  sent: string[]
  closed: { code: number | undefined; reason: string }[]
  onopen: (() => void) | undefined
  onmessage: ((event: { data: string }) => void) | undefined
  onclose: ((event: { code: number }) => void) | undefined
  onerror: (() => void) | undefined
  send: (payload: string) => void
  close: (code?: number, reason?: string) => void
}

const harness = () => {
  const sockets: FakeSocket[] = []
  const urls: { url: string; headers: Record<string, string> }[] = []
  const delays: number[] = []
  const pending = new Map<number, () => void>()
  const intervals = new Map<number, () => void>()
  let next = 1
  let clock = 1_000
  const socketOf = (url: string, init: { headers: Record<string, string> }): WebSocket => {
    urls.push({ url, headers: init.headers })
    const socket: FakeSocket = {
      sent: [],
      closed: [],
      onopen: undefined,
      onmessage: undefined,
      onclose: undefined,
      onerror: undefined,
      send: (payload) => socket.sent.push(payload),
      close: (code, reason) => socket.closed.push({ code, reason: reason ?? '' }),
    }
    sockets.push(socket)
    return socket as unknown as WebSocket
  }
  return {
    sockets,
    urls,
    delays,
    socketOf,
    timers: {
      setTimeout: ((fn: () => void, ms: number) => {
        const id = next++
        delays.push(ms)
        pending.set(id, fn)
        return id
      }) as unknown as typeof setTimeout,
      clearTimeout: ((id: number) => {
        pending.delete(id)
      }) as unknown as typeof clearTimeout,
      setInterval: ((fn: () => void) => {
        const id = next++
        intervals.set(id, fn)
        return id
      }) as unknown as typeof setInterval,
      clearInterval: ((id: number) => {
        intervals.delete(id)
      }) as unknown as typeof clearInterval,
    },
    now: () => clock,
    pending: () => pending.size,
    watching: () => intervals.size,
    passes: (ms: number): void => {
      clock += ms
      for (const fn of [...intervals.values()]) fn()
    },
    fire: (): void => {
      const due = [...pending.values()]
      pending.clear()
      for (const fn of due) fn()
    },
  }
}

const framesOf = (socket: FakeSocket): MacClientFrame[] =>
  socket.sent.map((payload) => JSON.parse(payload) as MacClientFrame)

const host = (frame: MacHostFrame): string => JSON.stringify(frame)

const clientOf = (
  args: {
    token?: string | undefined
    sink?: (emit: (frame: MacClientFrame) => void) => MacFrameSink
  } = {},
) => {
  const fake = harness()
  const client = createMacLinkClient({
    apiOrigin: 'http://api.example.test/',
    token: () => ('token' in args ? args.token : 'tok-1'),
    deviceId: () => 'dev-1',
    appVersion: () => '1.2.3',
    socketOf: fake.socketOf,
    timers: fake.timers,
    now: fake.now,
    random: () => 0.5,
    ...(args.sink === undefined ? {} : { sink: args.sink }),
  })
  return { client, fake }
}

describe('createMacLinkClient', () => {
  test('opens the ws url with the bearer and says hello with a stable device id', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onopen?.()

    expect(fake.urls[0]).toEqual({
      url: 'ws://api.example.test/mac-link',
      headers: { authorization: 'Bearer tok-1' },
    })
    expect(framesOf(fake.sockets[0] as FakeSocket)).toEqual([
      { type: 'hello', v: 1, token: 'tok-1', deviceId: 'dev-1', appVersion: '1.2.3' },
    ])
  })

  test('never opens a socket while signed out', () => {
    const { client, fake } = clientOf({ token: undefined })
    client.start()

    expect(fake.sockets).toEqual([])
    expect(client.status()).toEqual({ connected: false, attempts: 0 })
  })

  test('reports connected only after ready', () => {
    const { client, fake } = clientOf()
    client.start()
    expect(client.status().connected).toBe(false)

    fake.sockets[0]?.onmessage?.({ data: host({ type: 'ready', deviceId: 'dev-1' }) })

    expect(client.status().connected).toBe(true)
  })

  test('answers a ping with a pong', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onopen?.()
    fake.sockets[0]?.onmessage?.({ data: host({ type: 'ping' }) })

    expect(framesOf(fake.sockets[0] as FakeSocket).at(-1)).toEqual({ type: 'pong' })
  })

  test('hands open, rpc and close frames to the sink', () => {
    const seen: string[] = []
    const { client, fake } = clientOf({
      sink: () => ({
        open: (args) => seen.push(`open:${args.channelId}`),
        rpc: (args) => seen.push(`rpc:${args.channelId}`),
        close: (args) => seen.push(`close:${args.channelId}`),
        disconnected: () => seen.push('disconnected'),
      }),
    })
    client.start()
    fake.sockets[0]?.onmessage?.({
      data: host({
        type: 'open',
        channelId: 'c1',
        server: { name: 'paper', transport: { kind: 'stdio', command: 'paper' } },
      }),
    })
    fake.sockets[0]?.onmessage?.({
      data: host({ type: 'rpc', channelId: 'c1', message: { jsonrpc: '2.0', id: 1 } }),
    })
    fake.sockets[0]?.onmessage?.({ data: host({ type: 'close', channelId: 'c1' }) })

    expect(seen).toEqual(['open:c1', 'rpc:c1', 'close:c1'])
  })

  test('reconnects with backoff after a drop and resets attempts on ready', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onclose?.({ code: 1006 })

    expect(fake.delays).toEqual([BACKOFF_BASE_MS])
    expect(client.status().attempts).toBe(1)

    fake.fire()
    expect(fake.sockets).toHaveLength(2)

    fake.sockets[1]?.onmessage?.({ data: host({ type: 'ready', deviceId: 'dev-1' }) })
    expect(client.status().attempts).toBe(0)

    fake.sockets[1]?.onclose?.({ code: 1006 })
    expect(fake.delays).toEqual([BACKOFF_BASE_MS, BACKOFF_BASE_MS])
  })

  test('stops reconnecting on a rejected token', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onclose?.({ code: 4401 })

    expect(fake.pending()).toBe(0)
    expect(client.status().connected).toBe(false)
  })

  test('stop clears the pending reconnect and closes the socket', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onclose?.({ code: 1006 })
    expect(fake.pending()).toBe(1)

    client.stop()

    expect(fake.pending()).toBe(0)
    fake.fire()
    expect(fake.sockets).toHaveLength(1)
  })

  test('replaces a socket that went silent without closing', () => {
    const seen: string[] = []
    const { client, fake } = clientOf({
      sink: () => ({
        open: () => undefined,
        rpc: () => undefined,
        close: () => undefined,
        disconnected: () => seen.push('disconnected'),
      }),
    })
    client.start()
    fake.sockets[0]?.onmessage?.({ data: host({ type: 'ready', deviceId: 'dev-1' }) })

    fake.passes(MAC_LINK_SILENCE_LIMIT_MS + 1)

    expect(client.status().connected).toBe(false)
    expect(seen).toEqual(['disconnected'])
    expect(fake.sockets[0]?.closed).toHaveLength(1)
    expect(fake.watching()).toBe(0)

    fake.fire()
    fake.sockets[1]?.onmessage?.({ data: host({ type: 'ready', deviceId: 'dev-1' }) })
    fake.sockets[0]?.onclose?.({ code: 1006 })

    expect(fake.sockets).toHaveLength(2)
    expect(client.status()).toEqual({ connected: true, attempts: 0 })
  })

  test('replaces a socket that never became ready', () => {
    const { client, fake } = clientOf()
    client.start()

    fake.passes(MAC_LINK_SILENCE_LIMIT_MS + 1)
    fake.fire()

    expect(fake.sockets).toHaveLength(2)
  })

  test('keeps a socket while pings arrive', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onmessage?.({ data: host({ type: 'ready', deviceId: 'dev-1' }) })

    for (let ping = 0; ping < 5; ping += 1) {
      fake.passes(20_000)
      fake.sockets[0]?.onmessage?.({ data: host({ type: 'ping' }) })
    }

    expect(client.status().connected).toBe(true)
    expect(fake.sockets).toHaveLength(1)
    expect(fake.watching()).toBe(1)
  })

  test('stop ends the silence watch', () => {
    const { client, fake } = clientOf()
    client.start()
    expect(fake.watching()).toBe(1)

    client.stop()

    expect(fake.watching()).toBe(0)
  })

  test('sends a frame only while a socket is held', () => {
    const { client, fake } = clientOf()
    client.start()
    client.send({ type: 'pong' })

    expect(framesOf(fake.sockets[0] as FakeSocket)).toEqual([{ type: 'pong' }])

    client.stop()
    client.send({ type: 'pong' })
    expect(framesOf(fake.sockets[0] as FakeSocket)).toEqual([{ type: 'pong' }])
  })

  test('says where the operator is as soon as the link is ready', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onopen?.()
    client.activity({ sessionId: 's1' })
    client.activity({})
    expect(framesOf(fake.sockets[0] as FakeSocket).map((frame) => frame.type)).toEqual(['hello'])

    fake.sockets[0]?.onmessage?.({ data: host({ type: 'ready', deviceId: 'dev-1' }) })
    expect(framesOf(fake.sockets[0] as FakeSocket).slice(1)).toEqual([
      { type: 'activity', sessionId: 's1' },
    ])

    client.activity({ sessionId: 's2' })
    client.activity({})
    expect(framesOf(fake.sockets[0] as FakeSocket).slice(2)).toEqual([
      { type: 'activity', sessionId: 's2' },
      { type: 'activity' },
    ])
  })

  test('drops a report that grew old while the link was down', () => {
    const { client, fake } = clientOf()
    client.start()
    client.activity({ sessionId: 's1' })

    fake.passes(ACTIVITY_FRESH_MS + 1)
    fake.fire()
    fake.sockets[1]?.onmessage?.({ data: host({ type: 'ready', deviceId: 'dev-1' }) })

    expect(framesOf(fake.sockets[1] as FakeSocket)).toEqual([])
  })

  test('ignores a malformed host frame', () => {
    const { client, fake } = clientOf()
    client.start()
    fake.sockets[0]?.onmessage?.({ data: 'not json' })

    expect(client.status().connected).toBe(false)
  })
})
