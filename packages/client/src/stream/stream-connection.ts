import { EStreamCacheOutcome, type StreamServerMessage } from '@dltech/atlas-protocol'

import {
  EStreamConnectionState,
  initialConnectionState,
  reduceConnection,
  type ConnectionEffect,
  type ConnectionInput,
  type ConnectionState,
} from './connection-machine'
import { createConnectionNetwork } from './connection-network'
import { createConnectionTimers } from './connection-timers'
import { createListRetry, type ListRetry } from './list-retry'
import { memorySessionLog } from './session-log'
import { createSessionFollower, type SessionFollower } from './session-follower'
import { fetchOlderOf } from './session-older'
import { createSessionsList, sessionsListFrameHandler, type SessionsList } from './sessions-list'
import { clearWatchdog, createStreamHandlers } from './stream-handlers'
import type { StreamConnection, StreamConnectionArgs } from './stream-connection-types'
import { createFollowHealth, followInputOf, followWithTailFallback } from './stream-follow'
import { lifecycleInputOf, recoversStream, renewsWatchdog } from './stream-recovery'
import { createWarmFollows } from './warm-follows'
import { browserNetworkSignal, type FollowArgs, type StreamSubscription } from './stream-ports'

export type {
  FollowedSession,
  StreamConnection,
  StreamConnectionArgs,
} from './stream-connection-types'

type Held = { subscription: StreamSubscription | undefined; epoch: number; watchdog: unknown }

type Followed = Held & {
  id: string
  sessionId: string
  threadId: string | undefined
  follower: SessionFollower
  cache: EStreamCacheOutcome | undefined
  hydration: { ms: number; reason: string | undefined } | undefined
  health: ReturnType<typeof createFollowHealth>
}

type Listed = Held & { list: SessionsList; retry: ListRetry; stop(): void }

export const createStreamConnection = (args: StreamConnectionArgs): StreamConnection => {
  const { scheduler } = args
  let machine: ConnectionState = initialConnectionState()
  let generation = 0
  let nextId = 0
  let tailUnsupported = false
  const timers = createConnectionTimers({
    scheduler,
    onFire: (timer) => dispatch({ type: 'timer-fired', timer }),
  })
  const followed = new Map<string, Followed>()
  const lists = new Set<Listed>()
  const warm = createWarmFollows<Followed>()
  const writeFailures = { count: 0 }

  const stopSubscription = (holder: Followed | Listed): void => {
    if ('retry' in holder) holder.retry.cancel()
    holder.epoch += 1
    clearWatchdog({ scheduler, holder })
    holder.subscription?.close()
    holder.subscription = undefined
  }

  function dispatch(input: ConnectionInput): void {
    const before = machine.phase
    const step = reduceConnection({ state: machine, input, random: scheduler.random() })
    machine = step.state
    if (machine.phase !== before) {
      for (const entry of followed.values()) entry.follower.setConnection(machine.phase)
      watchNetwork(machine.phase)
    }
    for (const effect of step.effects) run(effect)
  }

  const watchNetwork = createConnectionNetwork({
    signal: args.networkSignal ?? browserNetworkSignal,
    onOnline: () => dispatch({ type: 'network-online' }),
  })

  const subscribeFollow = (entry: Followed): void => {
    stopSubscription(entry)
    const epoch = entry.epoch
    let opened = false
    const handlers = handlersOf(entry, (frame) => entry.follower.handleMessage(frame))
    const cache = entry.cache ?? EStreamCacheOutcome.Empty
    entry.cache = EStreamCacheOutcome.Resumed
    const hydration = entry.hydration
    entry.hydration = undefined
    entry.subscription = followWithTailFallback({
      transport: args.transport,
      input: followInputOf({
        sessionId: entry.sessionId,
        threadId: entry.threadId,
        cursor: entry.follower.cursor(),
        cache,
        hydrateMs: hydration?.ms,
        hydrateError: hydration?.reason,
        health: entry.health.take(),
      }),
      handlers: {
        ...handlers,
        handleFrame: (frame) => {
          if (entry.epoch !== epoch) return
          entry.health.accept()
          opened = true
          handlers.handleFrame(frame)
        },
      },
      views: args.views,
      tailUnsupported,
      sawFrame: () => opened,
      onUnsupportedTail: () => resnap(entry, { tailUnsupported: true }),
    })
  }

  const live = (): boolean =>
    machine.phase === EStreamConnectionState.Connecting ||
    machine.phase === EStreamConnectionState.Open

  const subscribeWhenHydrated = (entry: Followed): void => {
    const born = generation
    void Promise.all([entry.follower.hydrated, entry.health.cacheStoreReady]).then(([result]) => {
      if (!live() || born !== generation || followed.get(entry.id) !== entry) return
      if (entry.cache === undefined) {
        entry.cache = result.outcome
        entry.hydration = { ms: result.ms, reason: result.reason }
      }
      subscribeFollow(entry)
    })
  }

  const subscribeList = (entry: Listed): void => {
    stopSubscription(entry)
    entry.subscription = args.transport.list(handlersOf(entry, sessionsListFrameHandler(entry)))
  }

  const subscribeAll = (): void => {
    generation += 1
    for (const entry of followed.values()) subscribeWhenHydrated(entry)
    for (const entry of lists) subscribeList(entry)
  }

  const abortAll = (): void => {
    generation += 1
    for (const entry of followed.values()) {
      entry.follower.checkpoint()
      stopSubscription(entry)
    }
    for (const entry of lists) stopSubscription(entry)
  }

  const run = (effect: ConnectionEffect): void => {
    if (effect.type === 'subscribe') subscribeAll()
    else if (effect.type === 'abort') abortAll()
    else if (effect.type === 'schedule') timers.schedule(effect)
    else timers.cancel(effect.timer)
  }

  const handlersOf = (holder: Followed | Listed, onFrame: (frame: StreamServerMessage) => void) =>
    createStreamHandlers({
      holder,
      scheduler,
      clearWatchdog: (target) => clearWatchdog({ scheduler, holder: target }),
      renews:
        'follower' in holder
          ? (frame) =>
              renewsWatchdog({ connection: holder.follower.getSnapshot().connection, frame })
          : undefined,
      onStall: () => reconnect(holder),
      onFrame: (frame) => {
        if (lifecycle(frame)) return
        if (recovers(holder, frame)) return
        onFrame(frame)
      },
      onFailure: (status) => dispatch({ type: 'failure', status }),
      onEnd: () => dispatch({ type: 'ended' }),
    })

  const lifecycle = (frame: StreamServerMessage): boolean => {
    const input = lifecycleInputOf(frame)
    if (input === undefined) return false
    dispatch(input)
    return true
  }

  const reconnect = (holder: Followed | Listed): void => {
    stopSubscription(holder)
    dispatch({ type: 'failure', status: undefined })
  }

  const recovers = (holder: Followed | Listed, frame: StreamServerMessage): boolean => {
    if (!('follower' in holder) || !recoversStream(frame)) return false
    reconnect(holder)
    return true
  }

  const resnap = (entry: Followed, extra: { tailUnsupported?: boolean } = {}): void => {
    if (extra.tailUnsupported === true) tailUnsupported = true
    entry.follower.markResubscribing()
    subscribeFollow(entry)
  }

  const ensureConnected = (): void => {
    if (machine.phase === EStreamConnectionState.Closed && machine.reason === undefined) {
      dispatch({ type: 'connect' })
    } else if (machine.phase === EStreamConnectionState.Backoff) {
      dispatch({ type: 'reconnect-requested' })
    }
  }

  const newEntryOf = ({ sessionId, threadId, log }: FollowArgs): Followed => {
    nextId += 1
    const id = `s${nextId}`
    const entry: Followed = {
      id,
      sessionId,
      threadId,
      follower: createSessionFollower({
        sessionId,
        log: log ?? memorySessionLog(),
        scheduler,
        onResnap: () => resnap(entry),
        onTailUnsupported: () => resnap(entry, { tailUnsupported: true }),
        ...fetchOlderOf({ transport: args.transport, threadId }),
        eventSchema: args.eventSchema,
        knownEventTypes: args.knownEventTypes,
        views: args.views,
        writeFailures,
      }),
      cache: undefined,
      hydration: undefined,
      health: createFollowHealth({ takeHealth: () => entry.follower.takeHealth(), log }),
      subscription: undefined,
      epoch: 0,
      watchdog: undefined,
    }
    return entry
  }

  const follow: StreamConnection['follow'] = (followArgs) => {
    const reused = warm.take(followArgs)
    reused?.follower.markResubscribing()
    if (reused !== undefined) {
      reused.cache = EStreamCacheOutcome.Memory
      reused.hydration = undefined
    }
    const entry = reused ?? newEntryOf(followArgs)
    ensureConnected()
    followed.set(entry.id, entry)
    entry.follower.setConnection(machine.phase)
    if (live()) subscribeWhenHydrated(entry)
    let open = true
    return {
      ...entry.follower,
      close: () => {
        if (!open || followed.get(entry.id) !== entry) return
        open = false
        entry.follower.checkpoint()
        entry.follower.close()
        followed.delete(entry.id)
        stopSubscription(entry)
        if (entry.follower.getSnapshot().error === undefined) warm.keep({ key: entry, entry })
      },
    }
  }

  const followSessions: StreamConnection['followSessions'] = () => {
    const entry: Listed = {
      list: createSessionsList(),
      retry: createListRetry({ scheduler, live, resubscribe: () => subscribeList(entry) }),
      stop: () => stopSubscription(entry),
      subscription: undefined,
      epoch: 0,
      watchdog: undefined,
    }
    ensureConnected()
    lists.add(entry)
    if (live()) subscribeList(entry)
    return {
      ...entry.list.view,
      close: () => {
        lists.delete(entry)
        stopSubscription(entry)
      },
    }
  }

  return {
    follow,
    followSessions,
    connect: () => dispatch({ type: 'connect' }),
    reconnect: () => dispatch({ type: 'reconnect-requested' }),
    close: () => dispatch({ type: 'close-requested' }),
    state: () => machine.phase,
  }
}
