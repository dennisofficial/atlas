import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import {
  macDeviceMessageSchema,
  macLinkChannel,
  macLinkDeviceChannel,
  macLinkReturnChannel,
  macRelayFrameSchema,
  type MacDeviceMessage,
  type MacRelayFrame,
} from '@dltech/atlas-protocol/mac-link'
import { Redis } from 'ioredis'
import type { z } from 'zod'

import { createMacAffinityStore, type MacAffinityStore } from './affinity-store'
import { createMacDeviceStore, type MacDeviceStore } from './device-store'
import type { MacRelayRedis } from './redis-port'

export type MacLinkRelay = MacDeviceStore &
  MacAffinityStore & {
    publish(userId: string, frame: MacRelayFrame): Promise<void>
    publishToDevice(args: {
      userId: string
      deviceId: string
      message: MacDeviceMessage
    }): Promise<void>
    listen(userId: string, listener: (frame: MacRelayFrame) => void): Promise<() => Promise<void>>
    listenDevice(
      args: { userId: string; deviceId: string },
      listener: (message: MacDeviceMessage) => void,
    ): Promise<() => Promise<void>>
    announce(userId: string): Promise<void>
    onReturn(userId: string, listener: () => void): Promise<() => Promise<void>>
    close(): Promise<void>
  }

export const createMacLinkRelay = (args: {
  url: string
  instanceId: string
  log?: LogPort | undefined
  clients?: { publisher: MacRelayRedis; subscriber: MacRelayRedis } | undefined
}): MacLinkRelay => {
  const options = { keepAlive: 10_000, maxRetriesPerRequest: 3 }
  const publisher =
    args.clients?.publisher ?? (new Redis(args.url, options) as unknown as MacRelayRedis)
  const subscriber =
    args.clients?.subscriber ??
    (new Redis(args.url, { ...options, autoResubscribe: false }) as unknown as MacRelayRedis)
  const listeners = new Map<string, Set<(raw: string) => void>>()
  let closing: Promise<void> | undefined

  const logError = (message: string, error: unknown): void => {
    args.log?.error({ source: 'bus.mac-link', message, ...logFieldsOf({ error }) })
  }

  const deliver = (channel: string, raw: string): void => {
    for (const listener of [...(listeners.get(channel) ?? [])]) listener(raw)
  }

  const foreignListenerOf =
    <T extends { origin: string }>(schema: z.ZodType<T>, listener: (message: T) => void) =>
    (raw: string): void => {
      const parsed = schema.safeParse(safeJson(raw))
      if (!parsed.success) {
        logError('dropped a malformed mac relay frame', parsed.error)
        return
      }
      if (parsed.data.origin !== args.instanceId) listener(parsed.data)
    }

  const follow = async (
    channel: string,
    listener: (raw: string) => void,
  ): Promise<() => Promise<void>> => {
    const existing = listeners.get(channel)
    if (existing === undefined) {
      listeners.set(channel, new Set([listener]))
      await subscriber.subscribe(channel)
    } else {
      existing.add(listener)
    }
    let released = false
    return async () => {
      if (released) return
      released = true
      const current = listeners.get(channel)
      current?.delete(listener)
      if (current === undefined || current.size > 0) return
      listeners.delete(channel)
      await subscriber.unsubscribe(channel)
    }
  }

  subscriber.on('error', (error) => logError('redis mac-link subscriber error', error))
  publisher.on('error', (error) => logError('redis mac-link publisher error', error))
  subscriber.on('ready', () => {
    const channels = [...listeners.keys()]
    if (channels.length === 0) return
    void subscriber
      .subscribe(...channels)
      .catch((error: unknown) => logError('redis mac-link resubscribe failed', error))
  })
  subscriber.on('message', (channel, raw) => deliver(channel as string, raw as string))

  const quit = async (client: MacRelayRedis): Promise<void> => {
    await client.quit().catch(() => client.disconnect())
  }

  return {
    ...createMacDeviceStore({ redis: publisher, logError }),
    ...createMacAffinityStore({ redis: publisher, logError }),
    async publish(userId, frame) {
      await publisher.publish(macLinkChannel(userId), JSON.stringify(frame))
    },
    async publishToDevice({ userId, deviceId, message }) {
      await publisher.publish(macLinkDeviceChannel({ userId, deviceId }), JSON.stringify(message))
    },
    async listen(userId, listener) {
      return await follow(macLinkChannel(userId), foreignListenerOf(macRelayFrameSchema, listener))
    },
    async listenDevice(of, listener) {
      return await follow(
        macLinkDeviceChannel(of),
        foreignListenerOf(macDeviceMessageSchema, listener),
      )
    },
    async announce(userId) {
      await publisher.publish(macLinkReturnChannel(userId), userId)
    },
    async onReturn(userId, listener) {
      return await follow(macLinkReturnChannel(userId), () => listener())
    },
    async close() {
      closing ??= Promise.all([quit(subscriber), quit(publisher)]).then(() => undefined)
      await closing
    },
  }
}

const safeJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}
