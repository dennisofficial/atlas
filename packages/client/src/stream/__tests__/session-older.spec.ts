import { describe, expect, it } from 'bun:test'
import { EMPTY_VISIBILITY, type RecordEvent } from '@dltech/atlas-core'

import { OLDER_FETCH_LIMIT, OLDER_FETCH_REQUESTS, olderOverHttp } from '../session-older'
import type { OlderEventsPage } from '../stream-ports'
import { mintUserEvents } from './support'

const THREAD = mintUserEvents({ count: 3000 })

const seqsOf = (events: readonly RecordEvent[]) => events.map((event) => event.seq)

const serverOf = (args: { pageCap?: number; failOnCall?: number }) => {
  const calls: number[] = []
  const fetchOlder = async (input: {
    afterSeq: number
    limit: number
  }): Promise<OlderEventsPage> => {
    calls.push(input.afterSeq)
    if (calls.length === args.failOnCall) throw new Error('boom')
    const capped = Math.min(input.limit, args.pageCap ?? input.limit)
    const matching = THREAD.filter((event) => event.seq > input.afterSeq)
    const events = matching
      .slice(0, capped)
      .filter((event) => event.seq <= input.afterSeq + input.limit)
    const last = events[events.length - 1]
    const truncated = (args.pageCap ?? Infinity) < input.limit && last !== undefined
    return truncated ? { events, next: last.seq } : { events }
  }
  return { calls, fetchOlder }
}

const scan = (args: {
  fetchOlder: (input: { afterSeq: number; limit: number }) => Promise<OlderEventsPage>
  beforeSeq: number
  count?: number
}) =>
  olderOverHttp({
    fetchOlder: args.fetchOlder,
    beforeSeq: args.beforeSeq,
    count: args.count ?? 200,
    visibility: EMPTY_VISIBILITY,
  })

describe('olderOverHttp', () => {
  it('reaches the thread start and reports floor 1', async () => {
    const server = serverOf({})
    const result = await scan({ fetchOlder: server.fetchOlder, beforeSeq: 50 })
    expect(seqsOf(result.events)).toEqual(Array.from({ length: 49 }, (_, index) => index + 1))
    expect(result.floor).toBe(1)
  })

  it('follows next across a truncated page and leaves no gap', async () => {
    const server = serverOf({ pageCap: 100 })
    const result = await scan({ fetchOlder: server.fetchOlder, beforeSeq: 1001, count: 400 })
    const seqs = seqsOf(result.events)
    expect(seqs).toHaveLength(400)
    seqs.forEach((seq, index) => {
      if (index > 0) expect(seq).toBe((seqs[index - 1] as number) + 1)
    })
    expect(seqs[seqs.length - 1]).toBe(1000)
  })

  it('keeps only completed ranges when a request fails midway', async () => {
    const server = serverOf({ failOnCall: 2 })
    const result = await scan({ fetchOlder: server.fetchOlder, beforeSeq: 1001, count: 2000 })
    expect(seqsOf(result.events)).toEqual(
      Array.from({ length: OLDER_FETCH_LIMIT }, (_, index) => 601 + index),
    )
    expect(result.floor).toBe(601)
  })

  it('does not report the start when the first request fails', async () => {
    const result = await scan({
      fetchOlder: async () => {
        throw new Error('down')
      },
      beforeSeq: 500,
    })
    expect(result.events).toEqual([])
    expect(result.floor).toBe(500)
  })

  it('stops at the request budget and reports how far it read', async () => {
    const server = serverOf({})
    const result = await olderOverHttp({
      fetchOlder: async (input) => {
        await Promise.resolve()
        server.calls.push(input.afterSeq)
        return { events: [] }
      },
      beforeSeq: 9001,
      count: 200,
      visibility: EMPTY_VISIBILITY,
    })
    expect(server.calls).toHaveLength(OLDER_FETCH_REQUESTS)
    expect(result.events).toEqual([])
    expect(result.floor).toBe(9001 - OLDER_FETCH_REQUESTS * OLDER_FETCH_LIMIT)
  })

  it('drops a range that the budget cuts off midway', async () => {
    const server = serverOf({ pageCap: 10 })
    const result = await scan({ fetchOlder: server.fetchOlder, beforeSeq: 3001 })
    expect(server.calls).toHaveLength(OLDER_FETCH_REQUESTS)
    expect(result.events).toEqual([])
    expect(result.floor).toBe(3001)
  })
})
