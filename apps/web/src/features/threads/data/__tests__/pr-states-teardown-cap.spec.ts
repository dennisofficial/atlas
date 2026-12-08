import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'

import {
  type AnalyticsClient,
  initAnalytics,
  resetAnalyticsForTests,
} from '@/lib/analytics/analytics'

import {
  PR_STATES_LINGER_MS,
  PR_STATES_STREAM_ENDED_EVENT,
  PR_STATES_TEARDOWN_REPORTS_PER_WINDOW,
  PR_STATES_TEARDOWN_WINDOW_MS,
  resetPrStatesTeardownReportsForTests,
  subscribeApiPrStates,
} from '../api-pr-states-source'
import { prStatesSourceRig } from './api-pr-states.fixture'

const teardowns: Record<string, unknown>[] = []

const client: AnalyticsClient = {
  capture: (event, props) => {
    if (event === PR_STATES_STREAM_ENDED_EVENT) teardowns.push(props)
  },
  identify: () => {},
  reset: () => {},
  captureException: () => {},
}

const churn = (cycles: number) => {
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    const rig = prStatesSourceRig()
    subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS)
  }
}

describe('pr states teardown report cap', () => {
  beforeEach(() => {
    teardowns.length = 0
    resetPrStatesTeardownReportsForTests()
    initAnalytics({ enabled: true, client })
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    resetAnalyticsForTests()
  })

  it('sends at most the window cap when consumers churn past the linger', () => {
    churn(PR_STATES_TEARDOWN_REPORTS_PER_WINDOW + 2)

    expect(teardowns.length).toBe(PR_STATES_TEARDOWN_REPORTS_PER_WINDOW)
  })

  it('carries the suppressed count on the first event of the next window', () => {
    churn(PR_STATES_TEARDOWN_REPORTS_PER_WINDOW + 2)
    jest.advanceTimersByTime(PR_STATES_TEARDOWN_WINDOW_MS)
    churn(1)

    expect(teardowns.at(-1)?.suppressed).toBe(2)
    expect(teardowns.filter((props) => 'suppressed' in props)).toHaveLength(1)
  })

  it('keeps one stream open and reports it once across overlapping lingers', () => {
    const rig = prStatesSourceRig()
    const first = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    first()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS - 1)
    const second = subscribeApiPrStates({ subscribe: rig.subscribe, onStates: () => {} })
    second()
    jest.advanceTimersByTime(PR_STATES_LINGER_MS * 3)

    expect(rig.peak()).toBe(1)
    expect(teardowns).toHaveLength(1)
  })
})
