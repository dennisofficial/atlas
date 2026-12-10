import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { initAnalytics, resetAnalyticsForTests, type AnalyticsClient } from '../analytics'
import { ESidebarSource, markSidebarReady, recordPageLoad, resetAppLoadForTests } from '../app-load'

const timing = {
  startTime: 0,
  responseStart: 100,
  domContentLoadedEventEnd: 200,
  loadEventEnd: 300,
}

let captured: { event: string; props: Record<string, unknown> }[] = []

const recorder: AnalyticsClient = {
  capture: (event, props) => captured.push({ event, props }),
  identify: () => {},
  reset: () => {},
  captureException: () => {},
}

beforeEach(() => {
  captured = []
  resetAnalyticsForTests()
  resetAppLoadForTests()
  initAnalytics({ enabled: true, client: recorder })
})

afterEach(() => {
  resetAppLoadForTests()
  resetAnalyticsForTests()
})

describe('app_loaded', () => {
  it('reports when the sidebar painted and whether the cache painted it', () => {
    recordPageLoad(timing)
    markSidebarReady({ source: ESidebarSource.Cache, at: 450 })
    expect(captured).toEqual([
      {
        event: 'app_loaded',
        props: {
          ttfb_ms: 100,
          dom_content_loaded_ms: 200,
          load_ms: 300,
          first_sidebar_ms: 450,
          sidebar_source: 'cache',
        },
      },
    ])
  })

  it('keeps the first sidebar paint when the sidebar is ready before the load event', () => {
    markSidebarReady({ source: ESidebarSource.Network, at: 250 })
    markSidebarReady({ source: ESidebarSource.Cache, at: 260 })
    recordPageLoad(timing)
    expect(captured[0]?.props).toMatchObject({ first_sidebar_ms: 250, sidebar_source: 'network' })
  })
})
