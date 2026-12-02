import { describe, expect, it } from 'bun:test'
import type { RecordEventBody } from '@dltech/atlas-core'
import { EStreamResetReason } from '@dltech/atlas-protocol'

import { memorySessionLog, type SessionLog } from '../session-log'
import { createSessionFollower, type SessionFollower } from '../session-follower'
import { createFakeScheduler, eventsMessage, mintEvents, settle, userSaid } from './support'
import { plain, replayOf, tailBaseMessageOf } from './tail-support'

const SESSION = 'session-1'
const TAIL_FROM = 2_001
const TOTAL = 2_500
const CACHED = 1_000

const bodies: RecordEventBody[] = Array.from({ length: TOTAL }, (_, index) => userSaid(`m${index}`))
bodies[TOTAL - 1] = { type: 'history-rewound', toSeq: 99 }

const deferred = () => {
  let resolve: () => void = () => undefined
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const followerOf = (args: {
  log: SessionLog
  fetchOlder?: Parameters<typeof createSessionFollower>[0]['fetchOlder']
}): SessionFollower =>
  createSessionFollower({
    sessionId: SESSION,
    log: args.log,
    scheduler: createFakeScheduler().scheduler,
    onResnap: () => undefined,
    fetchOlder: args.fetchOlder,
  })

const openFarBehind = async () => {
  const all = mintEvents({ bodies })
  const prefix = all.slice(0, TAIL_FROM - 1)
  const base = tailBaseMessageOf({ all: prefix, full: replayOf(prefix), tailFrom: TAIL_FROM })
  const gate = deferred()
  const memory = memorySessionLog()
  const log: SessionLog = {
    ...memory,
    readRange: async (input) => {
      const cached = await memory.readRange(input)
      await gate.promise
      return cached
    },
  }
  const follower = followerOf({ log })
  await memory.appendPage({ sessionId: SESSION, events: all.slice(0, CACHED) })
  follower.handleMessage({
    type: 'reset',
    id: 's1',
    reason: EStreamResetReason.TooFarBehind,
    tailFrom: TAIL_FROM,
  })
  follower.handleMessage(base)
  await settle()
  return { all, follower, gate, memory }
}

const seqsOf = (follower: SessionFollower): number[] =>
  follower.getSnapshot().events.map((event) => event.seq)

describe('a cached repaint that a later state overtook', () => {
  it('drops the cached events a rewind hid while the read was running', async () => {
    const { all, follower, gate } = await openFarBehind()

    follower.handleMessage(eventsMessage({ id: 's1', events: all.slice(TOTAL - 1), live: true }))
    await settle()
    gate.resolve()
    await settle()

    expect(seqsOf(follower)).not.toContain(500)
    expect(seqsOf(follower)).toContain(1)
  })

  it('drops the cached events when a reset arrived while the read was running', async () => {
    const { follower, gate } = await openFarBehind()

    follower.handleMessage({
      type: 'reset',
      id: 's1',
      reason: EStreamResetReason.Fork,
      tailFrom: 0,
    })
    await settle()
    gate.resolve()
    await settle()

    expect(follower.getSnapshot().events).toEqual([])
  })

  it('drops the older events a rewind hid while the fetch was running', async () => {
    const all = mintEvents({ bodies })
    const gate = deferred()
    const follower = followerOf({
      log: memorySessionLog(),
      fetchOlder: async (input) => {
        await gate.promise
        return {
          events: all
            .filter(
              (event) => event.seq > input.afterSeq && event.seq <= input.afterSeq + input.limit,
            )
            .map(plain),
        }
      },
    })

    follower.handleMessage(
      eventsMessage({ id: 's1', events: all.slice(TAIL_FROM - 1, TAIL_FROM + 4), live: true }),
    )
    await settle()
    const loaded = follower.loadOlder()
    await settle()

    follower.handleMessage(eventsMessage({ id: 's1', events: all.slice(TOTAL - 1), live: true }))
    await settle()
    gate.resolve()
    await loaded
    await settle()

    expect(loaded).toBeDefined()
    expect(follower.getSnapshot().events).toEqual([])
  })
})
