import { describe, expect, it } from 'bun:test'

import {
  memorySessionLog,
  restoredWindowResultOf,
  type SessionLog,
} from '@dltech/atlas-client/stream'
import { EStreamCacheOutcome } from '@dltech/atlas-protocol'
import { mintUserEvents } from '@dltech/atlas-client/stream-fixture'

import { queuedSessionLog } from '../session-cache-queue'

const headAt = (seq: number) => ({ seq, hash: `h${seq}` })

describe('the queued session log', () => {
  it('runs appends in the order they were asked for', async () => {
    const order: number[] = []
    const slow = (seq: number): Promise<void> =>
      new Promise((resolve) =>
        setTimeout(
          () => {
            order.push(seq)
            resolve()
          },
          seq === 1 ? 10 : 0,
        ),
      )
    const log = queuedSessionLog({
      ...memorySessionLog(),
      appendPage: ({ head }) => slow(head?.seq ?? 0),
    } satisfies SessionLog)

    await Promise.all([
      log.appendPage({ sessionId: 's1', events: [], head: headAt(1) }),
      log.appendPage({ sessionId: 's2', events: [], head: headAt(2) }),
    ])

    expect(order).toEqual([1, 2])
  })

  it('rejects failed operations to their caller and runs later operations in order', async () => {
    const order: string[] = []
    const failure = new Error('disk')
    const log = queuedSessionLog({
      ...memorySessionLog(),
      appendPage: async ({ sessionId }) => {
        order.push(sessionId)
        if (sessionId === 'first') throw failure
      },
    } satisfies SessionLog)

    const first = log.appendPage({ sessionId: 'first', events: [], head: headAt(1) })
    const second = log.appendPage({ sessionId: 'second', events: [], head: headAt(2) })
    const third = log.appendPage({ sessionId: 'third', events: [], head: headAt(3) })
    await expect(first).rejects.toBe(failure)
    await Promise.all([second, third, log.drain()])

    expect(order).toEqual(['first', 'second', 'third'])
  })

  it('reports a failed restore through the queue instead of an empty cache', async () => {
    const log = queuedSessionLog({
      ...memorySessionLog(),
      loadSnapshot: async () => {
        throw new Error('disk')
      },
    })

    expect(await restoredWindowResultOf({ log, sessionId: 's1' })).toEqual({
      outcome: EStreamCacheOutcome.Failed,
      window: undefined,
      completeFrom: undefined,
      reason: 'Error',
    })
  })

  it('forwards archived collection in queue order', async () => {
    const order: string[] = []
    const inner = Object.assign(memorySessionLog(), {
      appendPage: async () => {
        order.push('append')
      },
      collectArchived: async (args: { now: number }) => {
        order.push(`collect ${args.now}`)
      },
    })
    const log = queuedSessionLog(inner)

    void log.appendPage({ sessionId: 's1', events: [], head: headAt(1) })
    await log.collectArchived?.({ sessions: [{ sessionId: 's1', archived: true }], now: 7 })

    expect(order).toEqual(['append', 'collect 7'])
  })

  it('leaves a log without archived collection without one', () => {
    const log = queuedSessionLog(memorySessionLog())

    expect(log.collectArchived).toBeUndefined()
  })

  it('drops archived collection once stopped', async () => {
    let called = 0
    const inner = Object.assign(memorySessionLog(), {
      collectArchived: async () => {
        called += 1
      },
    })
    const log = queuedSessionLog(inner)

    log.stop()
    await log.collectArchived?.({ sessions: [{ sessionId: 's1', archived: true }], now: 7 })

    expect(called).toBe(0)
  })

  it('drains and stops taking work', async () => {
    const inner = memorySessionLog()
    const log = queuedSessionLog(inner)
    const events = mintUserEvents({ count: 2 })

    void log.appendPage({ sessionId: 's1', events, head: headAt(2) })
    log.stop()
    await log.drain()

    expect(await inner.readTail({ sessionId: 's1', count: 10 })).toEqual([])
  })
})
