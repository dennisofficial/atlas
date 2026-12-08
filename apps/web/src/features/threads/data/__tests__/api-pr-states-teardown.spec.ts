import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'

import { EGithubPrStatesFrame } from '@dltech/atlas-wire/web'

import {
  type AnalyticsClient,
  initAnalytics,
  resetAnalyticsForTests,
} from '@/lib/analytics/analytics'

import {
  EPrStatesTeardown,
  PR_STATES_LINGER_MS,
  PR_STATES_STREAM_ENDED_EVENT,
  resetPrStatesTeardownReportsForTests,
  subscribeApiPrStates,
} from '../api-pr-states-source'
import { prStateFrameOf, prStatesSourceRig } from './api-pr-states.fixture'

type Captured = { event: string; props: Record<string, unknown> }

const capturing = (): { client: AnalyticsClient; captured: Captured[] } => {
  const captured: Captured[] = []
  return {
    captured,
    client: {
      capture: (event, props) => captured.push({ event, props }),
      identify: () => {},
      reset: () => {},
      captureException: () => {},
    },
  }
}

const teardownsOf = (captured: readonly Captured[]) =>
  captured
    .filter((entry) => entry.event === PR_STATES_STREAM_ENDED_EVENT)
    .map((entry) => entry.props)

describe('subscribeApiPrStates teardown report', () => {
  let captured: Captured[] = []

  beforeEach(() => {
    const rig = capturing()
    captured = rig.captured
    resetPrStatesTeardownReportsForTests()
    initAnalytics({ enabled: true, client: rig.client })
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    resetAnalyticsForTests()
  })

  it('reports once when the last consumer unsubscribes, with the frames it saw', () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    rig.latest()?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    rig.latest()?.onData(prStateFrameOf(1))
    stop()
    stop()
    expect(teardownsOf(captured)).toEqual([])
    jest.advanceTimersByTime(PR_STATES_LINGER_MS)

    expect(teardownsOf(captured)).toEqual([
      {
        reason: EPrStatesTeardown.Unsubscribe,
        lifetime_ms: expect.any(Number),
        frames: 2,
        proven: false,
        module_copies: expect.any(Number),
      },
    ])
  })

  it('reports a completed stream and does not report it again on unsubscribe', () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    rig.latest()?.onData({ type: EGithubPrStatesFrame.Heartbeat })
    rig.latest()?.onComplete()
    stop()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS)

    expect(teardownsOf(captured).map((props) => props.reason)).toEqual([EPrStatesTeardown.Complete])
  })

  it('reports an errored stream once even when the transport also completes it', () => {
    const rig = prStatesSourceRig()
    const stop = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    rig.latest()?.onError(new Error('offline'))
    rig.latest()?.onComplete()
    stop()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS)

    expect(teardownsOf(captured)).toEqual([
      {
        reason: EPrStatesTeardown.Error,
        lifetime_ms: expect.any(Number),
        frames: 0,
        proven: false,
        module_copies: expect.any(Number),
      },
    ])
  })
})
