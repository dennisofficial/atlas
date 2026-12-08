import type { PluginViewFold } from '@dltech/atlas-core'
import type { EStreamCacheOutcome } from '@dltech/atlas-protocol'

import { clientViewKeyOf } from './session-view-key'
import type { SessionLog } from './session-log'
import type { SessionCursor } from './session-window'
import type {
  CacheHealth,
  StreamFollowInput,
  StreamSubscription,
  StreamSubscriptionHandlers,
  StreamTransport,
} from './stream-ports'

export const TAIL_REJECTED_STATUS = 400

export const createFollowHealth = (args: {
  takeHealth: () => CacheHealth
  log: SessionLog | undefined
}) => {
  let pending: CacheHealth | undefined
  const cacheStore = cacheStoreOf(args.log)
  return {
    cacheStoreReady: cacheStore.ready,
    take: (): CacheHealth => {
      const health = args.takeHealth()
      const writeError = pending?.writeError ?? health.writeError
      pending = {
        writeFailures: (pending?.writeFailures ?? 0) + health.writeFailures,
        degraded: (pending?.degraded ?? false) || health.degraded,
        skippedEvents: (pending?.skippedEvents ?? 0) + health.skippedEvents,
        unreadableBase: (pending?.unreadableBase ?? 0) + health.unreadableBase,
        ...(writeError === undefined ? {} : { writeError }),
      }
      return cacheStore.id === undefined ? pending : { ...pending, cacheStore: cacheStore.id }
    },
    accept: (): void => {
      pending = undefined
    },
  }
}

export type CacheStore = { id: string | undefined; ready: Promise<unknown> }

export const CACHE_STORE_WAIT_MS = 250

const elapsed = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

export const cacheStoreOf = (log: SessionLog | undefined): CacheStore => {
  const store: CacheStore = { id: undefined, ready: Promise.resolve() }
  const pending = log?.storeId?.()
  if (pending === undefined) return store
  const settled = pending.then(
    (id) => {
      store.id = id
    },
    () => undefined,
  )
  store.ready = Promise.race([settled, elapsed(CACHE_STORE_WAIT_MS)])
  return store
}

export const followInputOf = (args: {
  sessionId: string
  threadId: string | undefined
  cursor: SessionCursor | undefined
  cache: EStreamCacheOutcome
  hydrateMs: number | undefined
  hydrateError?: string | undefined
  health: CacheHealth
}): StreamFollowInput => ({
  sessionId: args.sessionId,
  cache: args.cache,
  ...(args.health.cacheStore === undefined ? {} : { cacheStore: args.health.cacheStore }),
  ...(args.health.writeFailures === 0 ? {} : { writeFailures: args.health.writeFailures }),
  ...(args.health.degraded ? { degraded: true } : {}),
  ...(args.health.skippedEvents === 0 ? {} : { skippedEvents: args.health.skippedEvents }),
  ...(args.health.unreadableBase === 0 ? {} : { unreadableBase: args.health.unreadableBase }),
  ...(args.health.writeError === undefined ? {} : { writeError: args.health.writeError }),
  ...(args.hydrateError === undefined ? {} : { hydrateError: args.hydrateError }),
  ...(args.hydrateMs === undefined ? {} : { hydrateMs: args.hydrateMs }),
  ...(args.threadId === undefined ? {} : { threadId: args.threadId }),
  ...(args.cursor === undefined ? {} : { afterSeq: args.cursor.seq, afterHash: args.cursor.hash }),
})

export type TailFollowArgs = {
  transport: StreamTransport
  input: StreamFollowInput
  handlers: StreamSubscriptionHandlers
  views: readonly PluginViewFold[] | undefined
  tailUnsupported: boolean
  sawFrame: () => boolean
  onUnsupportedTail: () => void
}

export const followWithTailFallback = (args: TailFollowArgs): StreamSubscription => {
  if (args.tailUnsupported) return args.transport.follow(args.input, args.handlers)
  return args.transport.follow(
    { ...args.input, tailViewKey: clientViewKeyOf(args.views) },
    {
      ...args.handlers,
      handleFailure: (status) => {
        if (args.sawFrame() || status !== TAIL_REJECTED_STATUS) args.handlers.handleFailure(status)
        else args.onUnsupportedTail()
      },
    },
  )
}
