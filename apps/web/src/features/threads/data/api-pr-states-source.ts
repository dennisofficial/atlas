import {
  EGithubPrStatesFrame,
  type GithubPrStatesFrame,
  type PrStateWire,
} from '@dltech/atlas-wire/web'

import { api } from '@/lib/api-client'
import { track } from '@/lib/analytics/analytics'

import { prStateWireOfApi } from './pr-state-of-api'
import { pullRequestKeyOf } from '@dltech/atlas-session-details'
import { RECONNECT_CEILING_MS, reconnectDelayMs } from './reconnect'

export const subscribePrStatesFromApi: ApiPrStatesSubscribe = (handlers) =>
  api.githubPrs.states.subscribe(undefined, handlers)

export type ApiPrStatesSubscribe = (handlers: {
  onData: (frame: GithubPrStatesFrame) => void
  onError: (failure: unknown) => void
  onComplete: () => void
}) => { unsubscribe: () => void }

type Consumer = {
  onStates: (states: readonly PrStateWire[]) => void
}

type UnprovenEnding = { failures: number; at: number }

export enum EPrStatesTeardown {
  Error = 'error',
  Complete = 'complete',
  Unsubscribe = 'unsubscribe',
}

export const PR_STATES_STREAM_ENDED_EVENT = 'pr_states_stream_ended'

export const PR_STATES_LINGER_MS = 5_000

type LiveStream = { openedAt: number; frames: number }

const reportTeardown = (args: {
  stream: LiveStream
  reason: EPrStatesTeardown
  proven: boolean
}): void =>
  track(PR_STATES_STREAM_ENDED_EVENT, {
    reason: args.reason,
    lifetime_ms: Date.now() - args.stream.openedAt,
    frames: args.stream.frames,
    proven: args.proven,
  })

type SourceKey = object

const API_SOURCE_KEY: SourceKey = Object.freeze({ source: 'githubPrs.states' })

const sources = new WeakMap<SourceKey, ReturnType<typeof createSource>>()
const unprovenEndings = new WeakMap<SourceKey, UnprovenEnding>()

const retainedFailures = (key: SourceKey): number => {
  const held = unprovenEndings.get(key)
  if (held === undefined) return 0
  return Date.now() - held.at < RECONNECT_CEILING_MS ? held.failures : 0
}

function createSource({ key, subscribe }: { key: SourceKey; subscribe: ApiPrStatesSubscribe }) {
  const byKey = new Map<string, PrStateWire>()
  const versions = new Map<string, number>()
  const consumers = new Set<Consumer>()
  let states: readonly PrStateWire[] = []
  let stopped = false
  let generation = 0
  let failures = retainedFailures(key)
  let proven = false
  let current: { unsubscribe: () => void } | undefined
  let live: LiveStream | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let linger: ReturnType<typeof setTimeout> | undefined

  const recordEnding = () => {
    failures += 1
    unprovenEndings.set(key, { failures, at: Date.now() })
  }

  const recordHealthy = () => {
    failures = 0
    proven = true
    unprovenEndings.delete(key)
  }

  const close = () => {
    generation += 1
    clearTimeout(retry)
    retry = undefined
    const previous = current
    current = undefined
    previous?.unsubscribe()
  }

  const open = () => {
    retry = undefined
    if (stopped || consumers.size === 0) return
    generation += 1
    const mine = generation
    const isCurrent = () => !stopped && mine === generation
    let attachFrameSeen = false
    proven = false
    const stream: LiveStream = { openedAt: Date.now(), frames: 0 }
    live = stream

    const handleEnded = (reason: EPrStatesTeardown) => {
      if (!isCurrent()) return
      reportTeardown({ stream, reason, proven })
      close()
      recordEnding()
      retry = setTimeout(open, reconnectDelayMs(failures))
    }

    const handleData = (frame: GithubPrStatesFrame) => {
      if (!isCurrent()) return
      stream.frames += 1
      if (frame.type === EGithubPrStatesFrame.Heartbeat && attachFrameSeen) recordHealthy()
      attachFrameSeen = true
      if (frame.type !== EGithubPrStatesFrame.PrState) return
      const state = prStateWireOfApi(frame.state)
      if (state === undefined) return
      const key = pullRequestKeyOf(state)
      const held = versions.get(key)
      if (held !== undefined && frame.state.version <= held) return
      versions.set(key, frame.state.version)
      byKey.set(key, state)
      states = [...byKey.values()]
      for (const consumer of consumers) consumer.onStates(states)
    }

    try {
      const subscription = subscribe({
        onData: handleData,
        onError: () => handleEnded(EPrStatesTeardown.Error),
        onComplete: () => handleEnded(EPrStatesTeardown.Complete),
      })
      if (isCurrent()) current = subscription
      else subscription.unsubscribe()
    } catch {
      handleEnded(EPrStatesTeardown.Error)
    }
  }

  const openSoon = () => {
    if (failures === 0) open()
    else retry = setTimeout(open, reconnectDelayMs(failures))
  }

  const stop = () => {
    linger = undefined
    if (consumers.size > 0) return
    if (!proven && current !== undefined) recordEnding()
    if (current !== undefined && live !== undefined)
      reportTeardown({ stream: live, reason: EPrStatesTeardown.Unsubscribe, proven })
    stopped = true
    close()
    sources.delete(key)
  }

  return {
    add: (consumer: Consumer): (() => void) => {
      consumers.add(consumer)
      if (states.length > 0) consumer.onStates(states)
      clearTimeout(linger)
      linger = undefined
      if (consumers.size === 1 && current === undefined && retry === undefined) openSoon()
      return () => {
        if (!consumers.delete(consumer)) return
        if (consumers.size > 0) return
        linger = setTimeout(stop, PR_STATES_LINGER_MS)
      }
    },
  }
}

export function subscribeApiPrStates(args: {
  subscribe?: ApiPrStatesSubscribe | undefined
  onStates: Consumer['onStates']
}): () => void {
  const key = args.subscribe ?? API_SOURCE_KEY
  let source = sources.get(key)
  if (source === undefined) {
    source = createSource({ key, subscribe: args.subscribe ?? subscribePrStatesFromApi })
    sources.set(key, source)
  }
  return source.add({ onStates: args.onStates })
}
