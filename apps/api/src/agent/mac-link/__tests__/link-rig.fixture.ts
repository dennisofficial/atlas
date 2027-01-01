import {
  EBrowserAction,
  type BrowserInput,
  type BrowserResult,
  type MacHostFrame,
} from '@dltech/atlas-protocol/mac-link'

import { BROWSER_METHOD, macBrowserControlOf } from '../../browser/mac-browser-control'
import type { BrowserRunResult } from '../../browser/browser-port'
import { MacLinkRegistry, type MacSocket } from '../registry'
import { createMacLinkRelay } from '../relay'
import { fakeRedisHub } from './fake-redis-hub.fixture'

export const USER = 'u1'

export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

export const until = async (ready: () => boolean): Promise<void> => {
  const deadline = Date.now() + 2_000
  while (!ready()) {
    if (Date.now() > deadline) throw new Error('the awaited condition never held')
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

export const signalWait = (waitMs: number, signal = new AbortController().signal) => ({
  waitMs,
  signal,
})

export const paper = { name: 'paper', transport: { kind: 'stdio' as const, command: 'paper' } }

export const browse = ({
  host,
  userId = USER,
  sessionId = 's1',
  input = { action: EBrowserAction.Tabs },
  signal = new AbortController().signal,
}: {
  host: MacLinkRegistry
  userId?: string
  sessionId?: string
  input?: BrowserInput
  signal?: AbortSignal
}): Promise<BrowserRunResult> =>
  macBrowserControlOf({ macLink: host })
    .of({ sessionId, userId })
    .run({ callId: crypto.randomUUID(), input, signal, onStarted: () => undefined })

export const ranOn = (deviceId: string): BrowserResult => ({
  ok: true,
  message: `ran on ${deviceId}`,
})

export const linkRig = ({
  redisUrl,
  userId = USER,
}: {
  redisUrl?: string
  userId?: string
} = {}) => {
  const hub = fakeRedisHub()
  const hosts: MacLinkRegistry[] = []
  let clock = 1_000

  const instance = (instanceId: string, { now }: { now?: () => number } = {}) => {
    const relay = createMacLinkRelay(
      redisUrl === undefined
        ? {
            url: 'redis://unused',
            instanceId,
            clients: { publisher: hub.client(), subscriber: hub.client() },
          }
        : { url: redisUrl, instanceId },
    )
    const host = new MacLinkRegistry({ relay, instanceId, now: now ?? (() => clock) })
    hosts.push(host)
    return host
  }

  const mac = (host: MacLinkRegistry, deviceId: string) => {
    const sent: MacHostFrame[] = []
    const closes: number[] = []
    let heldOpens: (() => void)[] | undefined
    const answer = (frame: Parameters<MacLinkRegistry['handleSocketFrame']>[0]['frame']) =>
      void host.handleSocketFrame({ userId, deviceId, frame })
    const socket: MacSocket = {
      send: (frame) => {
        sent.push(frame)
        if (frame.type === 'open') {
          const opened = () => answer({ type: 'opened', channelId: frame.channelId })
          if (heldOpens === undefined) opened()
          else heldOpens.push(opened)
        }
        if (frame.type === 'rpc' && frame.message.method === BROWSER_METHOD)
          answer({
            type: 'rpc',
            channelId: frame.channelId,
            message: { jsonrpc: '2.0', id: frame.message.id, result: ranOn(deviceId) },
          })
      },
      close: (code) => closes.push(code),
    }
    return {
      deviceId,
      socket,
      sent,
      closes,
      opens: () => sent.filter((frame) => frame.type === 'open').length,
      actions: () => sent.filter((frame) => frame.type === 'rpc').length,
      holdOpens: () => {
        const queue: (() => void)[] = []
        heldOpens = queue
        return () => {
          heldOpens = undefined
          for (const opened of queue.splice(0)) opened()
        }
      },
      connect: () => {
        clock += 1_000
        return host.attach({ userId, deviceId, socket })
      },
      drop: () => host.detach({ userId, socket }),
      pong: () => host.touch({ userId, deviceId }),
      use: async (sessionId?: string) => {
        clock += 1_000
        await host.activity({ userId, deviceId, sessionId })
      },
    }
  }

  const close = async (): Promise<void> => {
    for (const host of hosts.splice(0)) await host.beforeApplicationShutdown()
  }

  return { hub, instance, mac, close }
}
