import type { MacHostFrame } from '@dltech/atlas-protocol/mac-link'

import { MacLinkRegistry, type MacSocket } from '../registry'
import { createMacLinkRelay } from '../relay'
import { fakeRedisHub } from './fake-redis-hub.fixture'

export const USER = 'u1'

export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

export const signalWait = (waitMs: number, signal = new AbortController().signal) => ({
  waitMs,
  signal,
})

export const paper = { name: 'paper', transport: { kind: 'stdio' as const, command: 'paper' } }

export const linkRig = () => {
  const hub = fakeRedisHub()
  let clock = 1_000

  const instance = (instanceId: string) => {
    const relay = createMacLinkRelay({
      url: 'redis://unused',
      instanceId,
      clients: { publisher: hub.client(), subscriber: hub.client() },
    })
    return new MacLinkRegistry({ relay, instanceId, now: () => clock })
  }

  const mac = (host: MacLinkRegistry, deviceId: string) => {
    const sent: MacHostFrame[] = []
    const closes: number[] = []
    const socket: MacSocket = {
      send: (frame) => {
        sent.push(frame)
        if (frame.type === 'open')
          void host.handleSocketFrame({
            userId: USER,
            deviceId,
            frame: { type: 'opened', channelId: frame.channelId },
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
      connect: () => {
        clock += 1_000
        return host.attach({ userId: USER, deviceId, socket })
      },
      drop: () => host.detach({ userId: USER, socket }),
      pong: () => host.touch({ userId: USER, deviceId }),
      use: async (sessionId?: string) => {
        clock += 1_000
        await host.activity({ userId: USER, deviceId, sessionId })
      },
    }
  }

  return { hub, instance, mac }
}
