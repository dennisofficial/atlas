import { Redis } from 'ioredis'
import type { z } from 'zod'

import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

export type WatchUnsubscribe = () => Promise<void>

export type WatchBus<Watch, Frame> = {
  requestWatch(request: Watch): Promise<void>
  onWatch(listener: (request: Watch) => void): () => void
  publish(args: { channel: string; frame: Frame }): Promise<void>
  subscribe(args: { channel: string; listener: (frame: Frame) => void }): Promise<WatchUnsubscribe>
  close(): Promise<void>
}

export const createWatchBus = <Watch, Frame>(args: {
  url: string
  subject: string
  watchChannel: string
  watchSchema: z.ZodType<Watch>
  frameSchema: z.ZodType<Frame>
  log?: LogPort | undefined
}): WatchBus<Watch, Frame> => {
  const { subject, watchChannel, watchSchema, frameSchema } = args
  const options = {
    // Upstash drops idle TCP connections after ~30 s.
    keepAlive: 10_000,
    maxRetriesPerRequest: 3,
  }
  const publisher = new Redis(args.url, options)
  const subscriber = new Redis(args.url, { ...options, autoResubscribe: false })
  const watchListeners = new Set<(request: Watch) => void>()
  const frameListeners = new Map<string, Set<(frame: Frame) => void>>()
  const channels = new Set<string>([watchChannel])
  let readyBefore = false
  let watchReady: Promise<unknown> | undefined
  let closing: Promise<void> | undefined

  const logError = (failure: { message: string; error: unknown }): void => {
    args.log?.error({
      source: `bus.${subject.replaceAll(' ', '-')}`,
      message: failure.message,
      ...logFieldsOf({ error: failure.error }),
    })
  }

  const subscribeChannels = (): Promise<unknown> =>
    subscriber.subscribe(...channels).catch((error: unknown) => {
      watchReady = undefined
      logError({ message: `subscribing to ${subject} channels failed`, error })
    })

  const ensureWatchChannel = (): Promise<unknown> => {
    watchReady ??= subscribeChannels()
    return watchReady
  }

  const receiveWatch = (raw: string): void => {
    const parsed = watchSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      logError({ message: `dropping a malformed ${subject} watch request`, error: parsed.error })
      return
    }
    for (const listener of [...watchListeners]) listener(parsed.data)
  }

  const receiveFrame = (received: { channel: string; raw: string }): void => {
    const listeners = frameListeners.get(received.channel)
    if (listeners === undefined) return
    const parsed = frameSchema.safeParse(JSON.parse(received.raw))
    if (!parsed.success) {
      logError({ message: `dropping a malformed ${subject} frame`, error: parsed.error })
      return
    }
    for (const listener of [...listeners]) listener(parsed.data)
  }

  publisher.on('error', (error: unknown) =>
    logError({ message: `redis ${subject} publisher error`, error }),
  )
  subscriber.on('error', (error: unknown) =>
    logError({ message: `redis ${subject} subscriber error`, error }),
  )
  subscriber.on('ready', () => {
    if (!readyBefore) {
      readyBefore = true
      return
    }
    void subscribeChannels()
  })
  subscriber.on('message', (channel: string, raw: string) => {
    try {
      if (channel === watchChannel) receiveWatch(raw)
      else receiveFrame({ channel, raw })
    } catch (error: unknown) {
      logError({ message: `dropping an unreadable ${subject} message`, error })
    }
  })

  const quit = async (client: Redis): Promise<void> => {
    await client.quit().catch(() => client.disconnect())
  }

  return {
    async requestWatch(request) {
      const parsed = watchSchema.safeParse(request)
      if (!parsed.success) {
        logError({ message: `dropping a malformed ${subject} watch request`, error: parsed.error })
        return
      }
      await ensureWatchChannel()
      await publisher
        .publish(watchChannel, JSON.stringify(parsed.data))
        .catch((error: unknown) =>
          logError({ message: `publishing a ${subject} watch request failed`, error }),
        )
    },

    onWatch(listener) {
      watchListeners.add(listener)
      void ensureWatchChannel()
      return () => {
        watchListeners.delete(listener)
      }
    },

    async publish({ channel, frame }) {
      const parsed = frameSchema.safeParse(frame)
      if (!parsed.success) {
        logError({ message: `dropping a malformed ${subject} frame`, error: parsed.error })
        return
      }
      await publisher
        .publish(channel, JSON.stringify(parsed.data))
        .catch((error: unknown) =>
          logError({ message: `publishing ${subject} on ${channel} failed`, error }),
        )
    },

    async subscribe({ channel, listener }) {
      const listeners = frameListeners.get(channel) ?? new Set()
      const first = listeners.size === 0
      listeners.add(listener)
      frameListeners.set(channel, listeners)
      if (first) {
        channels.add(channel)
        await subscriber
          .subscribe(channel)
          .catch((error: unknown) =>
            logError({ message: `subscribing to ${subject} on ${channel} failed`, error }),
          )
      }
      return async () => {
        const current = frameListeners.get(channel)
        if (current === undefined) return
        current.delete(listener)
        if (current.size > 0) return
        frameListeners.delete(channel)
        channels.delete(channel)
        await subscriber.unsubscribe(channel).catch(() => undefined)
      }
    },

    async close() {
      closing ??= Promise.all([quit(publisher), quit(subscriber)]).then(() => undefined)
      await closing
    },
  }
}
