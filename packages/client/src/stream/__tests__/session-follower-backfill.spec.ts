import { describe, expect, it } from 'bun:test'
import type { RecordEvent, RecordEventBody } from '@dltech/atlas-core'
import { EStreamResetReason, type StreamServerMessage } from '@dltech/atlas-protocol'

import { EStreamConnectionState } from '../connection-machine'
import { memorySessionLog, SESSION_LOG_STRUCTURE_VERSION, type SessionLog } from '../session-log'
import { createSessionFollower, type SessionFollower } from '../session-follower'
import { eventsMessage, mintEvents, settle } from './support'
import { plain, replayOf, tailBaseMessageOf } from './tail-support'

const SESSION = 'session-1'
const TAIL_FROM = 2_001
const TOTAL = 2_500

const bodies: RecordEventBody[] = Array.from({ length: TOTAL }, (_, index) => ({
  type: 'user-said',
  text: `m${index}`,
}))

const logOf = (): RecordEvent[] => mintEvents({ bodies })

const pageServed = async (args: {
  events: readonly RecordEvent[]
  afterSeq: number
  limit: number
}): Promise<{ events: readonly unknown[]; next?: number | undefined }> => {
  const page = args.events.filter((event) => event.seq > args.afterSeq).slice(0, args.limit)
  const last = page.at(-1)
  const more = args.events.some((event) => event.seq > (last?.seq ?? args.afterSeq))
  return { events: page.map(plain), next: more ? (last?.seq ?? args.afterSeq) + 1 : undefined }
}

const opening = (args: {
  all: readonly RecordEvent[]
  log?: SessionLog
  fetchFails?: () => boolean
  fetches?: { afterSeq: number; limit: number }[]
}) => {
  const log = args.log ?? memorySessionLog()
  const full = replayOf(args.all)
  const base = tailBaseMessageOf({ all: args.all, full, tailFrom: TAIL_FROM })
  const fetches = args.fetches ?? []
  const follower: SessionFollower = createSessionFollower({
    sessionId: SESSION,
    log,
    scheduler: { now: () => 0, setTimeout: () => 1, clearTimeout: () => {}, random: () => 0.5 },
    onResnap: () => undefined,
    fetchOlder: async (input) => {
      fetches.push({ afterSeq: input.afterSeq, limit: input.limit })
      if (args.fetchFails?.() === true) throw new Error('offline')
      return pageServed({ events: args.all, afterSeq: input.afterSeq, limit: input.limit })
    },
  })
  return { follower, log, base, tail: args.all.slice(TAIL_FROM - 1) }
}

const openToLive = async (args: {
  follower: SessionFollower
  base: StreamServerMessage
  tail: readonly RecordEvent[]
}) => {
  args.follower.handleMessage(args.base)
  args.follower.handleMessage(eventsMessage({ id: 's1', events: args.tail, live: true }))
  await settle()
  await settle()
  await settle()
  await settle()
}

const seqsIn = async (args: {
  log: SessionLog
  fromSeq: number
  toSeq: number
}): Promise<number[]> =>
  (await args.log.readRange({ sessionId: SESSION, ...args })).map((event) => event.seq)

describe('the background backfill', () => {
  it('fills the log from seq 1 to the tail and paints it', async () => {
    const all = logOf()
    const { follower, log, base, tail } = opening({ all })

    await openToLive({ follower, base, tail })

    expect(await seqsIn({ log, fromSeq: 1, toSeq: TAIL_FROM - 1 })).toHaveLength(TAIL_FROM - 1)
    expect(follower.getSnapshot().events.map((event) => event.seq)[0]).toBe(1)
    expect(follower.getSnapshot().events).toHaveLength(TOTAL)
    expect((await log.loadSnapshot(SESSION))?.completeFrom).toBe(1)
  })

  it('restores the whole log once the backfill finished', async () => {
    const all = logOf()
    const first = opening({ all })
    await openToLive(first)
    const snapshot = await first.log.loadSnapshot(SESSION)
    expect(snapshot?.version).toBe(SESSION_LOG_STRUCTURE_VERSION)

    const restored = opening({ all, log: first.log })
    await restored.follower.hydrated

    expect(restored.follower.getSnapshot().events).toHaveLength(TOTAL)
    expect(restored.follower.getSnapshot().events[0]?.seq).toBe(1)
  })

  it('stops on a failed fetch and resumes on the next reach-live', async () => {
    const all = logOf()
    let offline = true
    const { follower, log, base, tail } = opening({ all, fetchFails: () => offline })

    await openToLive({ follower, base, tail })

    expect(await seqsIn({ log, fromSeq: 1, toSeq: TAIL_FROM - 1 })).toEqual([])
    expect((await log.loadSnapshot(SESSION))?.completeFrom).toBe(TAIL_FROM)

    offline = false
    follower.setConnection(EStreamConnectionState.Open)
    follower.handleMessage(
      eventsMessage({ id: 's1', events: all.slice(TAIL_FROM, TAIL_FROM + 2), live: true }),
    )
    await settle()
    await settle()
    await settle()
    await settle()

    expect(await seqsIn({ log, fromSeq: 1, toSeq: TAIL_FROM - 1 })).toHaveLength(TAIL_FROM - 1)
    expect((await log.loadSnapshot(SESSION))?.completeFrom).toBe(1)
  })
})

describe('a too-far-behind reset', () => {
  it('keeps the cached events and refills the gap', async () => {
    const all = logOf()
    const log = memorySessionLog()
    const first = opening({ all, log })
    first.follower.handleMessage(
      eventsMessage({ id: 's1', events: all.slice(0, 1_000), live: true }),
    )
    await settle()
    await settle()
    expect(await seqsIn({ log, fromSeq: 1, toSeq: 1_000 })).toHaveLength(1_000)

    first.follower.handleMessage({
      type: 'reset',
      id: 's1',
      reason: EStreamResetReason.TooFarBehind,
      tailFrom: TAIL_FROM,
    })
    first.follower.handleMessage(first.base)
    await settle()

    expect(first.follower.getSnapshot().events[0]?.seq).toBe(1)
    expect(await seqsIn({ log, fromSeq: 1, toSeq: 1_000 })).toHaveLength(1_000)

    first.follower.handleMessage(
      eventsMessage({ id: 's1', events: all.slice(TAIL_FROM - 1), live: true }),
    )
    await settle()
    await settle()
    await settle()
    await settle()

    expect(await seqsIn({ log, fromSeq: 1, toSeq: TAIL_FROM - 1 })).toHaveLength(TAIL_FROM - 1)
    expect((await log.loadSnapshot(SESSION))?.completeFrom).toBe(1)
  })

  it('drops the log on an ahead reset', async () => {
    const all = logOf()
    const log = memorySessionLog()
    const { follower } = opening({ all, log })
    follower.handleMessage(eventsMessage({ id: 's1', events: all.slice(0, 20), live: true }))
    await settle()

    follower.handleMessage({
      type: 'reset',
      id: 's1',
      reason: EStreamResetReason.Ahead,
      tailFrom: 0,
    })
    await settle()

    expect(await log.listSessions()).toEqual([])
    expect(follower.getSnapshot().events).toEqual([])
  })
})
