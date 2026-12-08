import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'

import { RECONNECT_CEILING_MS } from '../reconnect'

const { PR_STATES_LINGER_MS, subscribeApiPrStates } = await import(
  '../api-pr-states-source?default-source-spec'
)

const realEventSource = globalThis.EventSource
let opened = 0
let live = 0

class CountingEventSource extends EventTarget {
  readyState = 0
  constructor() {
    super()
    opened += 1
    live += 1
  }
  close() {
    if (this.readyState === 2) return
    this.readyState = 2
    live -= 1
  }
}

const settle = async () => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
}

beforeEach(() => {
  opened = 0
  live = 0
  Object.assign(globalThis, { EventSource: CountingEventSource })
  jest.useFakeTimers()
})
afterEach(() => {
  jest.advanceTimersByTime(PR_STATES_LINGER_MS)
  jest.useRealTimers()
  Object.assign(globalThis, { EventSource: realEventSource })
})

describe('the default githubPrs.states source', () => {
  it('shares one stream between callers that pass no subscribe function', async () => {
    const stopFirst = subscribeApiPrStates({ onStates: () => {} })
    await settle()
    stopFirst()
    const stopSecond = subscribeApiPrStates({ onStates: () => {} })
    const stopThird = subscribeApiPrStates({ onStates: () => {} })
    await settle()

    expect(opened).toBe(1)
    expect(live).toBe(1)
    stopSecond()
    stopThird()
  })

  it('keeps one stream while the sidebar effect re-runs on every render and navigation', async () => {
    let release = subscribeApiPrStates({ onStates: () => {} })
    for (let render = 0; render < 50; render += 1) {
      await settle()
      release()
      jest.advanceTimersByTime(100)
      release = subscribeApiPrStates({ onStates: () => {} })
    }
    await settle()

    expect(opened).toBeLessThanOrEqual(1)
    jest.advanceTimersByTime(RECONNECT_CEILING_MS)
    await settle()
    expect(opened).toBe(1)
    expect(live).toBe(1)
    release()
  })
})
