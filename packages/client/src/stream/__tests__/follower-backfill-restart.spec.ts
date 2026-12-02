import { describe, expect, it } from 'bun:test'
import { EMPTY_VISIBILITY } from '@dltech/atlas-core'

import { BACKFILL_RANGE, createFollowerBackfill } from '../follower-backfill'
import type { OlderEventsPage } from '../stream-ports'
import { mintUserEvents, settle } from './support'

const SESSION = 'session-1'
const TOTAL = 6_000
const TAIL_FROM = 2_001
const NEWER_FROM = 5_001

const events = mintUserEvents({ count: TOTAL })

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const pageServed = (args: { afterSeq: number; limit: number }): OlderEventsPage => {
  const page = events.filter((event) => event.seq > args.afterSeq).slice(0, args.limit)
  const last = page.at(-1)
  const more = events.some((event) => event.seq > (last?.seq ?? args.afterSeq))
  return { events: page.map(plain), next: more ? (last?.seq ?? args.afterSeq) + 1 : undefined }
}

const deferred = () => {
  let resolve: () => void = () => undefined
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const setup = () => {
  const gate = deferred()
  const calls: number[] = []
  const ranges: number[] = []
  let inFlight = 0
  let overlapped = false
  let completeFrom: number | undefined = TAIL_FROM
  const backfill = createFollowerBackfill({
    sessionId: SESSION,
    fetchOlder: async (input) => {
      inFlight += 1
      if (inFlight > 1) overlapped = true
      calls.push(input.afterSeq)
      try {
        if (calls.length === 1) await gate.promise
        return pageServed({ afterSeq: input.afterSeq, limit: input.limit })
      } finally {
        inFlight -= 1
      }
    },
    visibilityOf: () => EMPTY_VISIBILITY,
    completeFromOf: () => completeFrom,
    onRange: ({ fromSeq }) => {
      ranges.push(fromSeq)
      completeFrom = fromSeq
    },
  })
  return {
    backfill,
    gate,
    calls,
    ranges,
    overlapped: () => overlapped,
    moveTo: (from: number | undefined) => {
      completeFrom = from
    },
  }
}

describe('the backfill restart', () => {
  it('runs the latest start once the obsolete request settles', async () => {
    const running = setup()
    running.backfill.start()
    await settle()
    expect(running.calls).toEqual([TAIL_FROM - 1 - BACKFILL_RANGE])

    running.moveTo(NEWER_FROM)
    running.backfill.start()
    await settle()
    expect(running.calls).toHaveLength(1)

    running.gate.resolve()
    await settle()

    expect(running.overlapped()).toBe(false)
    expect(running.ranges[0]).toBe(NEWER_FROM - BACKFILL_RANGE)
  })

  it('stops every run on close, including the one already in flight', async () => {
    const running = setup()
    running.backfill.start()
    await settle()

    running.backfill.close()
    running.gate.resolve()
    await settle()

    expect(running.calls).toHaveLength(1)
    expect(running.ranges).toEqual([])
  })
})
