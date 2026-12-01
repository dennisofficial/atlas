import { describe, expect, it } from 'bun:test'

import { EStreamCacheOutcome, EStreamErrorCode, STREAM_STALL_MS } from '@dltech/atlas-protocol'

import { EStreamConnectionState } from '../connection-machine'
import { ESessionConnection } from '../follower-state'
import { clientViewKeyOf } from '../session-view-key'
import { createStreamConnection } from '../stream-connection'
import {
  createFakeScheduler,
  createFakeTransport,
  eventsMessage,
  headOf,
  mintUserEvents,
  settle,
} from './support'

const READY = { type: 'ready', v: 1, connectionId: 'c1' } as const

const BACKOFF_MS = 250

const setup = () => {
  const clock = createFakeScheduler()
  const fakes = createFakeTransport()
  const connection = createStreamConnection({
    transport: fakes.transport,
    scheduler: clock.scheduler,
  })
  return { connection, clock, ...fakes }
}

describe('the stream connection recovering a stalled catch-up', () => {
  it('fails a catch-up that only receives pongs and resumes from the last cursor', async () => {
    const { connection, clock, follows } = setup()
    const followed = connection.follow({ sessionId: 'session-1' })
    await settle()
    const events = mintUserEvents({ count: 2 })
    const head = headOf(events)
    follows[0]?.handlers.handleFrame(READY)
    follows[0]?.handlers.handleFrame(eventsMessage({ id: 's1', events, live: false }))
    expect(followed.getSnapshot().connection).toBe(ESessionConnection.CatchingUp)

    for (let beat = 0; beat < 3; beat += 1) {
      clock.advance(STREAM_STALL_MS / 4)
      follows[0]?.handlers.handleFrame({ type: 'pong' })
    }
    clock.advance(STREAM_STALL_MS / 8)
    follows[0]?.handlers.handleFrame({ type: 'pong' })
    expect(follows[0]?.closed).toBe(false)

    clock.advance(STREAM_STALL_MS / 8 - 1)
    expect(follows[0]?.closed).toBe(false)

    clock.advance(1)
    expect(follows[0]?.closed).toBe(true)
    expect(connection.state()).toBe(EStreamConnectionState.Backoff)

    clock.advance(BACKOFF_MS)
    await settle()
    expect(follows).toHaveLength(2)
    expect(follows[1]?.input).toEqual({
      sessionId: 'session-1',
      afterSeq: head.seq,
      afterHash: head.hash,
      cache: EStreamCacheOutcome.Resumed,
      tailViewKey: clientViewKeyOf([]),
    })
  })

  it('reconnects from the last cursor after an internal stream error', async () => {
    const { connection, clock, follows } = setup()
    const followed = connection.follow({ sessionId: 'session-1' })
    await settle()
    const events = mintUserEvents({ count: 2 })
    const head = headOf(events)
    follows[0]?.handlers.handleFrame(READY)
    follows[0]?.handlers.handleFrame(eventsMessage({ id: 's1', events, live: true }))

    follows[0]?.handlers.handleFrame({ type: 'error', id: 's1', code: EStreamErrorCode.Internal })
    expect(follows[0]?.closed).toBe(true)
    expect(connection.state()).toBe(EStreamConnectionState.Backoff)
    expect(followed.getSnapshot().error).toBeUndefined()

    follows[0]?.handlers.handleFrame(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
    )
    expect(followed.getSnapshot().events).toHaveLength(2)

    clock.advance(BACKOFF_MS)
    await settle()
    expect(follows).toHaveLength(2)
    expect(follows[1]?.input).toEqual({
      sessionId: 'session-1',
      afterSeq: head.seq,
      afterHash: head.hash,
      cache: EStreamCacheOutcome.Resumed,
      tailViewKey: clientViewKeyOf([]),
    })

    follows[1]?.handlers.handleFrame(READY)
    follows[1]?.handlers.handleFrame(
      eventsMessage({ id: 's2', events: mintUserEvents({ count: 1 }), live: true }),
    )
    expect(followed.getSnapshot().connection).toBe(ESessionConnection.Live)
  })

  it('backs off between repeated internal stream errors', async () => {
    const { connection, clock, follows } = setup()
    connection.follow({ sessionId: 'session-1' })
    await settle()
    const fail = (index: number): void => {
      follows[index]?.handlers.handleFrame(READY)
      follows[index]?.handlers.handleFrame({
        type: 'error',
        id: 's1',
        code: EStreamErrorCode.Internal,
      })
    }

    fail(0)
    clock.advance(BACKOFF_MS)
    await settle()
    expect(follows).toHaveLength(2)

    fail(1)
    clock.advance(BACKOFF_MS)
    await settle()
    expect(follows).toHaveLength(2)

    clock.advance(BACKOFF_MS)
    await settle()
    expect(follows).toHaveLength(3)
    expect(connection.state()).toBe(EStreamConnectionState.Connecting)
  })

  it('surfaces a semantic stream error without reconnecting', async () => {
    const { connection, clock, follows } = setup()
    const followed = connection.follow({ sessionId: 'session-1' })
    await settle()
    follows[0]?.handlers.handleFrame(READY)
    follows[0]?.handlers.handleFrame(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
    )
    follows[0]?.handlers.handleFrame({ type: 'error', id: 's1', code: EStreamErrorCode.NotFound })

    expect(follows[0]?.closed).toBe(false)
    expect(followed.getSnapshot().error).toBe(EStreamErrorCode.NotFound)
    for (let beat = 0; beat < 3; beat += 1) {
      clock.advance(STREAM_STALL_MS - 1_000)
      follows[0]?.handlers.handleFrame({ type: 'pong' })
    }
    await settle()
    expect(follows).toHaveLength(1)
    expect(connection.state()).toBe(EStreamConnectionState.Open)
  })
})
