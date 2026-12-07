import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'

import { EGithubPrStatesFrame, type PrStateWire } from '@dltech/atlas-wire/web'

import {
  PR_STATES_LINGER_MS,
  subscribeApiPrStates,
  type ApiPrStatesSubscribe,
} from '../api-pr-states-source'

const outlastLinger = () => jest.advanceTimersByTime(PR_STATES_LINGER_MS)

function frameOf({
  checksPassed,
  repo = 'o/r',
  version = checksPassed,
}: {
  checksPassed: number
  repo?: string
  version?: number
}) {
  return {
    type: EGithubPrStatesFrame.PrState as const,
    state: {
      repoFullName: repo,
      prNumber: 760,
      title: 't',
      url: 'u',
      state: 'open',
      headBranch: 'b',
      headSha: 's',
      checksRunning: 0,
      checksPassed,
      checksFailed: 0,
      mergeable: null,
      version,
      updatedAt: '',
    },
  }
}

function sourceRig() {
  const subscriptions: { handlers: Parameters<ApiPrStatesSubscribe>[0]; stops: number }[] = []
  const subscribe: ApiPrStatesSubscribe = (handlers) => {
    const entry = { handlers, stops: 0 }
    subscriptions.push(entry)
    return {
      unsubscribe: () => {
        entry.stops += 1
      },
    }
  }
  return { subscriptions, subscribe, push: () => subscriptions.at(-1)?.handlers }
}

describe('subscribeApiPrStates', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('keeps one stream across a remount inside the linger window and closes after it', () => {
    const rig = sourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => undefined })
    rig.push()?.onData(frameOf({ checksPassed: 1 }))
    stop()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS - 1)
    expect(rig.subscriptions[0]?.stops).toBe(0)
    const seen: (readonly PrStateWire[])[] = []
    const again = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => seen.push(states),
    })
    expect(seen.map((states) => states.map((state) => state.checksPassed))).toEqual([[1]])
    rig.push()?.onData(frameOf({ checksPassed: 2 }))
    expect(seen.at(-1)?.[0]?.checksPassed).toBe(2)
    again()
    outlastLinger()
    expect(rig.subscriptions).toHaveLength(1)
    expect(rig.subscriptions[0]?.stops).toBe(1)
  })

  it('accumulates and replaces api states by normalized repo and number', () => {
    const rig = sourceRig()
    const seen: (readonly PrStateWire[])[] = []
    const stop = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => seen.push(states),
    })
    rig.push()?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    rig.push()?.onData(frameOf({ checksPassed: 1 }))
    rig.push()?.onData(frameOf({ checksPassed: 2, repo: 'github.com/O/R' }))
    rig.push()?.onData(frameOf({ checksPassed: 3, repo: 'other/repo' }))
    stop()
    outlastLinger()
    expect(seen.map((states) => states.map((state) => state.checksPassed))).toEqual([
      [1],
      [2],
      [2, 3],
    ])
    expect(rig.subscriptions[0]?.stops).toBe(1)
  })

  it('ignores a frame whose version is not newer than the held one for that PR', () => {
    const rig = sourceRig()
    const seen: (readonly PrStateWire[])[] = []
    const stop = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => seen.push(states),
    })
    rig.push()?.onData(frameOf({ checksPassed: 5, version: 2 }))
    rig.push()?.onData(frameOf({ checksPassed: 1, version: 1 }))
    rig.push()?.onData(frameOf({ checksPassed: 7, version: 2, repo: 'github.com/O/R' }))
    rig.push()?.onData(frameOf({ checksPassed: 6, version: 3 }))
    stop()
    expect(seen.map((states) => states.map((state) => state.checksPassed))).toEqual([[5], [6]])
  })

  it('shares one connection, replays the cache, and broadcasts while any consumer remains', () => {
    const rig = sourceRig()
    const first: (readonly PrStateWire[])[] = []
    const second: (readonly PrStateWire[])[] = []
    const stopFirst = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => first.push(states),
    })
    rig.push()?.onData(frameOf({ checksPassed: 1 }))
    const stopSecond = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => second.push(states),
    })
    expect(rig.subscriptions).toHaveLength(1)
    expect(second).toEqual(first)
    rig.push()?.onData(frameOf({ checksPassed: 2 }))
    expect(second.at(-1)).toBe(first.at(-1))
    stopFirst()
    stopFirst()
    expect(rig.subscriptions[0]?.stops).toBe(0)
    rig.push()?.onData(frameOf({ checksPassed: 3 }))
    expect(first.at(-1)?.[0]?.checksPassed).toBe(2)
    expect(second.at(-1)?.[0]?.checksPassed).toBe(3)
    stopSecond()
    outlastLinger()
    expect(rig.subscriptions[0]?.stops).toBe(1)
    rig.push()?.onData(frameOf({ checksPassed: 4 }))
    expect(second.at(-1)?.[0]?.checksPassed).toBe(3)
  })

  it('does not conflate independent transports or retain cache after the last consumer leaves', async () => {
    const firstRig = sourceRig()
    const otherRig = sourceRig()
    const first: (readonly PrStateWire[])[] = []
    const other: (readonly PrStateWire[])[] = []
    const stopFirst = subscribeApiPrStates({
      subscribe: firstRig.subscribe,
      onStates: (states) => first.push(states),
    })
    const stopOther = subscribeApiPrStates({
      subscribe: otherRig.subscribe,
      onStates: (states) => other.push(states),
    })
    firstRig.push()?.onData(frameOf({ checksPassed: 1 }))
    expect(other).toEqual([])
    stopFirst()
    outlastLinger()
    const remounted: (readonly PrStateWire[])[] = []
    const stopRemounted = subscribeApiPrStates({
      subscribe: firstRig.subscribe,
      onStates: (states) => remounted.push(states),
    })
    jest.advanceTimersByTime(1100)
    expect(firstRig.subscriptions).toHaveLength(2)
    expect(remounted).toEqual([])
    stopRemounted()
    stopOther()
  })

  it('holds a churned consumer to the backoff instead of attaching at once', async () => {
    const rig = sourceRig()
    const churn = () => {
      const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => undefined })
      rig.push()?.onData(frameOf({ checksPassed: 1 }))
      stop()
      outlastLinger()
    }
    churn()
    expect(rig.subscriptions).toHaveLength(1)
    const restop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => undefined })
    expect(rig.subscriptions).toHaveLength(1)
    jest.advanceTimersByTime(1100)
    expect(rig.subscriptions).toHaveLength(2)
    restop()
  })

  it('forgets the churn history once a stream proves healthy', async () => {
    const rig = sourceRig()
    const churn = () => {
      const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => undefined })
      stop()
      outlastLinger()
    }
    churn()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => undefined })
    jest.advanceTimersByTime(1100)
    expect(rig.subscriptions).toHaveLength(2)
    rig.push()?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    rig.push()?.onData(frameOf({ checksPassed: 1 }))
    rig.push()?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    stop()
    outlastLinger()
    const remounted = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => undefined })
    expect(rig.subscriptions).toHaveLength(3)
    remounted()
  })

  it('reconnects once for duplicate endings, rejects stale frames, and cancels the final retry', async () => {
    const rig = sourceRig()
    const first: (readonly PrStateWire[])[] = []
    const second: (readonly PrStateWire[])[] = []
    const stopFirst = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => first.push(states),
    })
    const stopSecond = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => second.push(states),
    })
    const old = rig.push()
    old?.onData(frameOf({ checksPassed: 1 }))
    old?.onError(new Error('offline'))
    old?.onComplete()
    old?.onData(frameOf({ checksPassed: 99 }))
    expect(rig.subscriptions[0]?.stops).toBe(1)
    jest.advanceTimersByTime(1100)
    expect(rig.subscriptions).toHaveLength(2)
    rig.push()?.onData(frameOf({ checksPassed: 2 }))
    expect(first.at(-1)?.[0]?.checksPassed).toBe(2)
    expect(second.at(-1)?.[0]?.checksPassed).toBe(2)
    rig.push()?.onComplete()
    stopFirst()
    stopSecond()
    outlastLinger()
    expect(rig.subscriptions).toHaveLength(2)
  })

  it('cleans up a transport that completes synchronously during subscription', () => {
    let stops = 0
    const stop = subscribeApiPrStates({
      subscribe: (handlers) => {
        handlers.onComplete()
        return {
          unsubscribe: () => {
            stops += 1
          },
        }
      },
      onStates: () => undefined,
    })
    stop()
    outlastLinger()
    expect(stops).toBe(1)
  })
})
