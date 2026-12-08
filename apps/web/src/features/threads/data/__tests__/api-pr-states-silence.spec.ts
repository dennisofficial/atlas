import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'

import { EGithubPrStatesFrame } from '@dltech/atlas-wire/web'

import {
  type AnalyticsClient,
  initAnalytics,
  resetAnalyticsForTests,
} from '@/lib/analytics/analytics'

import {
  EPrStatesTeardown,
  PR_STATES_SILENCE_MS,
  PR_STATES_STREAM_ENDED_EVENT,
  resetPrStatesTeardownReportsForTests,
  subscribeApiPrStates,
} from '../api-pr-states-source'
import { RECONNECT_CEILING_MS } from '../reconnect'
import { prStateFrameOf, prStatesSourceRig } from './api-pr-states.fixture'

const recordTeardowns = () => {
  const teardowns: Record<string, unknown>[] = []
  const client: AnalyticsClient = {
    capture: (event, props) => {
      if (event === PR_STATES_STREAM_ENDED_EVENT) teardowns.push(props)
    },
    identify: () => {},
    reset: () => {},
    captureException: () => {},
  }
  initAnalytics({ enabled: true, client })
  return teardowns
}

describe('pr-states silent streams', () => {
  let teardowns: Record<string, unknown>[] = []

  beforeEach(() => {
    resetPrStatesTeardownReportsForTests()
    teardowns = recordTeardowns()
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    resetAnalyticsForTests()
  })

  it('recycles a stream that falls silent after the attach replay', () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    rig.latest()?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    rig.latest()?.onData(prStateFrameOf(1))

    jest.advanceTimersByTime(PR_STATES_SILENCE_MS - 1)
    expect(rig.connections[0]?.stops).toBe(0)
    jest.advanceTimersByTime(1)

    expect(rig.connections[0]?.stops).toBe(1)
    expect(teardowns).toEqual([
      expect.objectContaining({ reason: EPrStatesTeardown.Silent, proven: false, frames: 2 }),
    ])
    jest.advanceTimersByTime(RECONNECT_CEILING_MS)
    expect(rig.connections.length).toBeGreaterThanOrEqual(2)
    stop()
  })

  it('keeps a stream that heartbeats every 30 seconds', () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    for (let beat = 0; beat < 40; beat += 1) {
      rig.latest()?.onData({ type: EGithubPrStatesFrame.Heartbeat })
      jest.advanceTimersByTime(30_000)
    }

    expect(rig.connections).toHaveLength(1)
    expect(rig.connections[0]?.stops).toBe(0)
    expect(teardowns).toEqual([])
    stop()
  })
})
