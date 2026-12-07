import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'

import { EGithubPrStatesFrame, type PrStateWire } from '@dltech/atlas-wire/web'

import {
  PR_STATES_LINGER_MS,
  subscribeApiPrStates,
  type ApiPrStatesSubscribe,
} from '../api-pr-states-source'
import { prStateFrameOf, prStatesSourceRig } from './api-pr-states.fixture'

const attachAndDrop = (handlers: Parameters<ApiPrStatesSubscribe>[0] | undefined) => {
  handlers?.onData({ type: EGithubPrStatesFrame.Heartbeat })
  handlers?.onData(prStateFrameOf(1))
  handlers?.onComplete()
}

describe('subscribeApiPrStates reconnect', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('shares one subscription between consumers and replays cached states to a newcomer', () => {
    const rig = prStatesSourceRig()
    const sidebar: (readonly PrStateWire[])[] = []
    const details: (readonly PrStateWire[])[] = []
    const stopSidebar = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => sidebar.push(states),
    })
    rig.latest()?.onData(prStateFrameOf(3))
    const stopDetails = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => details.push(states),
    })
    expect(rig.connections).toHaveLength(1)
    expect(details.at(-1)).toBe(sidebar.at(-1))
    stopSidebar()
    rig.latest()?.onData(prStateFrameOf(4))
    expect(sidebar.at(-1)?.[0]?.checksPassed).toBe(3)
    expect(details.at(-1)?.[0]?.checksPassed).toBe(4)
    const remounted: (readonly PrStateWire[])[] = []
    const stopRemounted = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => remounted.push(states),
    })
    expect(rig.connections).toHaveLength(1)
    expect(remounted.at(-1)?.[0]?.checksPassed).toBe(4)
    stopRemounted()
    stopDetails()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS)
    expect(rig.active()).toBe(0)
  })

  it('reconnects a dropped stream once after a backoff and keeps cached states meanwhile', async () => {
    const rig = prStatesSourceRig()
    const seen: (readonly PrStateWire[])[] = []
    const stop = subscribeApiPrStates({
      subscribe: rig.subscribe,
      onStates: (states) => seen.push(states),
    })
    rig.latest()?.onData(prStateFrameOf(2))
    const dropped = rig.latest()
    dropped?.onError(new Error('offline'))
    dropped?.onComplete()
    expect(rig.connections[0]?.stops).toBe(1)
    expect(seen.at(-1)?.[0]?.checksPassed).toBe(2)
    jest.advanceTimersByTime(1100)
    expect(rig.connections).toHaveLength(2)
    rig.latest()?.onData(prStateFrameOf(5))
    expect(seen.at(-1)?.[0]?.checksPassed).toBe(5)
    expect(rig.peak()).toBe(1)
    stop()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS)
    expect(rig.active()).toBe(0)
  })

  it('backs off a stream that keeps ending right after its attach replay', async () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    attachAndDrop(rig.latest())
    jest.advanceTimersByTime(1100)
    expect(rig.connections).toHaveLength(2)
    attachAndDrop(rig.latest())
    jest.advanceTimersByTime(1100)
    expect(rig.connections).toHaveLength(2)
    stop()
  })

  it('keeps the first reconnect fast once a stream delivered a heartbeat past its attach', async () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    const stream = rig.latest()
    stream?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    stream?.onData(prStateFrameOf(2))
    stream?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    attachAndDrop(rig.latest())
    jest.advanceTimersByTime(1100)
    expect(rig.connections).toHaveLength(2)
    stop()
  })

  it('asks the transport for nothing but frames and endings', () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    expect(Object.keys({ ...rig.latest() }).sort()).toEqual(['onComplete', 'onData', 'onError'])
    stop()
  })
})
