import { describe, expect, it } from 'bun:test'

import type { RecordEvent } from '@dltech/atlas-core'

import { withOlderEvents, EMPTY_WINDOW, type SessionWindow } from '../session-window'
import { THROUGH_FETCH_LIMIT, THROUGH_MAX_REQUESTS, createThroughLoader } from '../session-through'
import type { OlderEventsPage } from '../stream-ports'
import { mintUserEvents } from './support'

const THREAD = mintUserEvents({ count: 20_000 })

const requestBudgetOf = (target: number, oldest: number): number =>
  Math.ceil((oldest - target) / THROUGH_FETCH_LIMIT)

const serverOf = (args: { pageCap?: number } = {}) => {
  const calls: { afterSeq: number; limit: number }[] = []
  const fetchOlder = async (input: {
    afterSeq: number
    limit: number
  }): Promise<OlderEventsPage> => {
    calls.push(input)
    const capped = Math.min(input.limit, args.pageCap ?? input.limit)
    const events = THREAD.filter(
      (event) => event.seq > input.afterSeq && event.seq <= input.afterSeq + capped,
    )
    const last = events[events.length - 1]
    const truncated = capped < input.limit && last !== undefined
    return truncated ? { events, next: last.seq } : { events }
  }
  return { calls, fetchOlder }
}

const loaderOver = (args: {
  fetchOlder: (input: { afterSeq: number; limit: number }) => Promise<OlderEventsPage>
  tail: readonly RecordEvent[]
}) => {
  let window: SessionWindow = withOlderEvents({ window: EMPTY_WINDOW, events: [...args.tail] })
  const loader = createThroughLoader({
    sessionId: 'session-1',
    windowOf: () => window,
    fetchOlder: async (input) => args.fetchOlder(input),
    extend: (visible) => {
      window = withOlderEvents({ window, events: [...visible] })
    },
  })
  return { load: loader, windowOf: () => window }
}

const tailOf = (count: number): RecordEvent[] => THREAD.slice(-count)

describe('loadThrough', () => {
  it('reaches a mark twenty thousand events back in a request per fetch limit', async () => {
    const server = serverOf()
    const { load, windowOf } = loaderOver({ fetchOlder: server.fetchOlder, tail: tailOf(200) })
    const oldest = tailOf(200)[0]?.seq ?? 0
    const loaded = await load(100)
    expect(loaded).toBeGreaterThan(19_000)
    expect(windowOf().events[0]?.seq).toBe(1)
    expect(server.calls.length).toBe(requestBudgetOf(100, oldest))
    expect(server.calls.length).toBeLessThan(THROUGH_MAX_REQUESTS)
  })

  it('does not fetch when the window already covers the mark', async () => {
    const server = serverOf()
    const { load } = loaderOver({ fetchOlder: server.fetchOlder, tail: tailOf(200) })
    expect(await load(19_900)).toBe(0)
    expect(server.calls).toHaveLength(0)
  })

  it('asks for the largest page the older endpoint serves', async () => {
    const server = serverOf()
    const { load } = loaderOver({ fetchOlder: server.fetchOlder, tail: tailOf(200) })
    await load(19_500)
    expect(server.calls[0]).toEqual({ afterSeq: 19_801 - THROUGH_FETCH_LIMIT, limit: 1_000 })
  })

  it('walks back one capped page at a time when the endpoint truncates by bytes', async () => {
    const server = serverOf({ pageCap: 100 })
    const { load, windowOf } = loaderOver({ fetchOlder: server.fetchOlder, tail: tailOf(200) })
    await load(19_500)
    expect(windowOf().events[0]?.seq).toBeLessThanOrEqual(19_500)
    expect(server.calls.length).toBeLessThanOrEqual(THROUGH_MAX_REQUESTS)
  })

  it('publishes only the ranges it completed, so a failed page leaves no hole', async () => {
    const server = serverOf({ pageCap: 100 })
    let attempts = 0
    const fetchOlder = (input: { afterSeq: number; limit: number }) => {
      attempts += 1
      if (attempts === 2) return Promise.reject(new Error('down'))
      return server.fetchOlder(input)
    }
    const { load, windowOf } = loaderOver({ fetchOlder, tail: tailOf(200) })
    expect(await load(19_000)).toBe(0)
    expect(windowOf().events[0]?.seq).toBe(19_801)
    expect(await load(19_000)).toBeGreaterThan(0)
    expect(windowOf().events[0]?.seq).toBeLessThanOrEqual(19_000)
  })

  it('loads a farther target when a nearer load is already in flight', async () => {
    const server = serverOf({ pageCap: 100 })
    let release = (): void => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let gated = false
    const fetchOlder = async (input: { afterSeq: number; limit: number }) => {
      if (!gated) {
        gated = true
        await gate
      }
      return server.fetchOlder(input)
    }
    const { load, windowOf } = loaderOver({ fetchOlder, tail: tailOf(200) })
    const near = load(19_000)
    const far = load(18_000)
    release()
    await Promise.all([near, far])
    expect(windowOf().events[0]?.seq).toBeLessThanOrEqual(18_000)
  })

  it('stops when the endpoint fails', async () => {
    const { load } = loaderOver({
      fetchOlder: () => Promise.reject(new Error('down')),
      tail: tailOf(200),
    })
    expect(await load(100)).toBe(0)
  })
})
