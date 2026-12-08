import {
  EGithubPrStatesFrame,
  type GithubPrStatesFrame,
  type PrStateWire,
} from '@dltech/atlas-wire/web'

import { api } from '@/lib/api-client'

import { prStateWireOfApi } from './pr-state-of-api'
import { pullRequestKeyOf } from '@dltech/atlas-session-details'
import { EPrStatesTeardown, type LiveStream, reportTeardown } from './pr-states-teardown-report'
import { RECONNECT_CEILING_MS, reconnectDelayMs } from './reconnect'

export {
  EPrStatesTeardown,
  PR_STATES_STREAM_ENDED_EVENT,
  PR_STATES_TEARDOWN_REPORTS_PER_WINDOW,
  PR_STATES_TEARDOWN_WINDOW_MS,
  resetPrStatesTeardownReportsForTests,
} from './pr-states-teardown-report'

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

export const PR_STATES_LINGER_MS = 5_000

export const PR_STATES_SILENCE_MS = 75_000

type SourceKey = object

const API_SOURCE_KEY: SourceKey = Object.freeze({ source: 'githubPrs.states' })

type PrStatesSource = { add: (consumer: Consumer) => () => void }

const sources = new WeakMap<SourceKey, PrStatesSource>()
const unprovenEndings = new WeakMap<SourceKey, UnprovenEnding>()

const retainedFailures = (key: SourceKey): number => {
  const held = unprovenEndings.get(key)
  if (held === undefined) return 0
  return Date.now() - held.at < RECONNECT_CEILING_MS ? held.failures : 0
}

function createSource({
  key,
  subscribe,
}: {
  key: SourceKey
  subscribe: ApiPrStatesSubscribe
}): PrStatesSource {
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
  let silence: ReturnType<typeof setTimeout> | undefined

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
    clearTimeout(silence)
    silence = undefined
    const previous = current
    current = undefined
    previous?.unsubscribe()
  }

  const open = () => {
    retry = undefined
    if (stopped || consumers.size === 0 || current !== undefined) return
    generation += 1
    const mine = generation
    const isCurrent = () => !stopped && mine === generation
    let attachFrameSeen = false
    proven = false
    const stream: LiveStream = { openedAt: Date.now(), frames: 0, reported: false }
    live = stream

    const handleEnded = (reason: EPrStatesTeardown) => {
      if (!isCurrent()) return
      reportTeardown({ stream, reason, proven })
      close()
      recordEnding()
      retry = setTimeout(open, reconnectDelayMs(failures))
    }

    const armSilence = () => {
      clearTimeout(silence)
      silence = setTimeout(() => handleEnded(EPrStatesTeardown.Silent), PR_STATES_SILENCE_MS)
    }

    const handleData = (frame: GithubPrStatesFrame) => {
      if (!isCurrent()) return
      armSilence()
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
      if (isCurrent()) {
        current = subscription
        armSilence()
      } else subscription.unsubscribe()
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
    if (stopped || consumers.size > 0) return
    if (!proven && current !== undefined) recordEnding()
    if (current !== undefined && live !== undefined)
      reportTeardown({ stream: live, reason: EPrStatesTeardown.Unsubscribe, proven })
    stopped = true
    close()
    live = undefined
    if (sources.get(key) === source) sources.delete(key)
  }

  const source: PrStatesSource = {
    add: (consumer: Consumer): (() => void) => {
      consumers.add(consumer)
      if (states.length > 0) consumer.onStates(states)
      clearTimeout(linger)
      linger = undefined
      if (consumers.size === 1 && current === undefined && retry === undefined) openSoon()
      return () => {
        if (!consumers.delete(consumer)) return
        if (consumers.size > 0) return
        clearTimeout(linger)
        linger = setTimeout(stop, PR_STATES_LINGER_MS)
      }
    },
  }
  return source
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
