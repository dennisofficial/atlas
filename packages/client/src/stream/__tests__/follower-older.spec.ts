import { describe, expect, it } from 'bun:test'
import type { RecordEvent } from '@dltech/atlas-core'

import { createOlderLoader } from '../follower-older'
import { memorySessionLog } from '../session-log'
import { applyPage, EMPTY_WINDOW, type SessionWindow } from '../session-window'
import type { OlderEventsPage } from '../stream-ports'
import { headOf, mintUserEvents } from './support'

const THREAD = mintUserEvents({ count: 6000 })

const windowFrom = (oldest: number): SessionWindow => {
  const events = THREAD.filter((event) => event.seq >= oldest).slice(0, 5)
  return applyPage({ window: EMPTY_WINDOW, page: { events, head: headOf(events) } })
}

const loaderOf = (args: {
  window: SessionWindow
  visibleSeqs?: (seq: number) => boolean
  failFirst?: boolean
}) => {
  const calls: number[] = []
  const extended: RecordEvent[][] = []
  let failed = false
  const load = createOlderLoader({
    log: memorySessionLog(),
    sessionId: 'session-1',
    windowOf: () => args.window,
    extend: (visible) => {
      extended.push([...visible])
    },
    fetchOlder: async (input): Promise<OlderEventsPage> => {
      calls.push(input.afterSeq)
      if (args.failFirst === true && !failed) {
        failed = true
        throw new Error('down')
      }
      const visible = args.visibleSeqs ?? (() => true)
      return {
        events: THREAD.filter(
          (event) =>
            event.seq > input.afterSeq &&
            event.seq <= input.afterSeq + input.limit &&
            visible(event.seq),
        ),
      }
    },
  })
  return { load, calls, extended }
}

describe('createOlderLoader', () => {
  it('returns 0 without fetching for an empty window', async () => {
    const loader = loaderOf({ window: EMPTY_WINDOW })
    expect(await loader.load()).toBe(0)
    expect(loader.calls).toEqual([])
  })

  it('returns 0 without fetching when the window already starts the thread', async () => {
    const loader = loaderOf({ window: windowFrom(1) })
    expect(await loader.load()).toBe(0)
    expect(loader.calls).toEqual([])
  })

  it('loads a page and extends the window', async () => {
    const loader = loaderOf({ window: windowFrom(1000) })
    expect(await loader.load()).toBe(200)
    expect(loader.extended).toHaveLength(1)
  })

  it('retries after a failed request instead of treating it as the start', async () => {
    const loader = loaderOf({ window: windowFrom(1000), failFirst: true })
    expect(await loader.load()).toBe(0)
    expect(await loader.load()).toBe(200)
  })

  it('crosses a hidden stretch longer than one call across successive calls', async () => {
    const loader = loaderOf({
      window: windowFrom(6000),
      visibleSeqs: (seq) => seq >= 6000 || seq <= 200,
    })
    expect(await loader.load()).toBe(0)
    const afterFirst = loader.calls.length
    expect(await loader.load()).toBe(200)
    expect(loader.calls.length).toBeGreaterThan(afterFirst)
    expect(loader.calls[afterFirst]).toBe(2800 - 1 - 400)
  })
})
