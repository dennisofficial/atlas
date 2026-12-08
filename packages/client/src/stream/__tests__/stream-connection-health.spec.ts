import { describe, expect, it } from 'bun:test'
import type { StreamServerMessage } from '@dltech/atlas-protocol'

import { memorySessionLog } from '../session-log'
import { createStreamConnection } from '../stream-connection'
import { CACHE_STORE_WAIT_MS } from '../stream-follow'
import {
  createFakeScheduler,
  createFakeTransport,
  eventsMessage,
  mintUserEvents,
  settle,
} from './support'
import { tailLogOf } from './tail-support'

const SESSION = 'session-1'
const READY = { type: 'ready', v: 1, connectionId: 'c1' } as const
const SKIPPED: StreamServerMessage = {
  type: 'events',
  id: 's1',
  events: [{ seq: 1, type: 'from-the-future' }],
  head: { seq: 1, hash: 'h1' },
  live: true,
}

const setup = () => {
  const clock = createFakeScheduler()
  const fakes = createFakeTransport()
  const connection = createStreamConnection({
    transport: fakes.transport,
    scheduler: clock.scheduler,
  })
  return { connection, clock, ...fakes }
}

const unreadableBase = (): StreamServerMessage => {
  const base = tailLogOf().base
  if (base.type !== 'base') throw new Error('expected base')
  return { ...base, view: { ...base.view, facts: null } }
}

describe('stream connection cache health', () => {
  it('carries the cache store id of the session log on every follow', async () => {
    const { connection, follows } = setup()
    const log = { ...memorySessionLog(), storeId: async () => 'store-1' }
    connection.follow({ sessionId: SESSION, log })
    await settle()
    expect(follows[0]?.input?.cacheStore).toBe('store-1')
  })

  it('sends no cache store id for a log without a store', async () => {
    const { connection, follows } = setup()
    connection.follow({ sessionId: SESSION })
    await settle()
    expect(follows[0]?.input).not.toHaveProperty('cacheStore')
  })

  it('follows without the cache store id when the store never answers', async () => {
    const { connection, follows } = setup()
    const log = { ...memorySessionLog(), storeId: () => new Promise<string>(() => undefined) }
    connection.follow({ sessionId: SESSION, log })
    await Bun.sleep(CACHE_STORE_WAIT_MS + 50)
    await settle()
    expect(follows).toHaveLength(1)
    expect(follows[0]?.input).not.toHaveProperty('cacheStore')
  })

  it('omits healthy zero counts on the first follow', async () => {
    const { connection, follows } = setup()
    connection.follow({ sessionId: SESSION })
    await settle()
    for (const field of ['writeFailures', 'degraded', 'skippedEvents', 'unreadableBase']) {
      expect(follows[0]?.input).not.toHaveProperty(field)
    }
  })

  it('reports skipped events and unreadable bases on resnap, then resets the counts', async () => {
    const { connection, follows } = setup()
    connection.follow({ sessionId: SESSION })
    await settle()
    follows[0]?.handlers.handleFrame(SKIPPED)
    follows[0]?.handlers.handleFrame(unreadableBase())
    expect(follows[1]?.input).toMatchObject({ skippedEvents: 1, unreadableBase: 1 })
    expect(follows[1]?.input).not.toHaveProperty('writeFailures')
    follows[1]?.handlers.handleFrame(READY)
    follows[1]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[2]?.input).not.toHaveProperty('skippedEvents')
    expect(follows[2]?.input).not.toHaveProperty('unreadableBase')
  })

  it('retains health across repeated failures before the first frame without duplicating it', async () => {
    const { connection, follows } = setup()
    connection.follow({ sessionId: SESSION })
    await settle()
    follows[0]?.handlers.handleFrame(SKIPPED)
    follows[0]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[1]?.input).toMatchObject({ skippedEvents: 1 })
    follows[1]?.handlers.handleFailure(502)
    follows[1]?.handlers.handleFrame(READY)
    connection.reconnect()
    await settle()
    expect(follows[2]?.input).toMatchObject({ skippedEvents: 1 })
    follows[2]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[3]?.input).toMatchObject({ skippedEvents: 1 })
    follows[3]?.handlers.handleFrame(READY)
    follows[3]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[4]?.input).not.toHaveProperty('skippedEvents')
  })

  it('retains health through a pre-frame tail rejection until the fallback receives a frame', async () => {
    const { connection, follows } = setup()
    connection.follow({ sessionId: SESSION })
    await settle()
    follows[0]?.handlers.handleFrame(SKIPPED)
    follows[0]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[1]?.input).toMatchObject({ skippedEvents: 1 })
    follows[1]?.handlers.handleFailure(400)
    expect(follows[2]?.input).toMatchObject({ skippedEvents: 1 })
    expect(follows[2]?.input).not.toHaveProperty('tailViewKey')
    follows[2]?.handlers.handleFrame(READY)
    follows[2]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[3]?.input).not.toHaveProperty('skippedEvents')
  })

  for (const accepted of [false, true]) {
    it(`adds pending write failures to the next report when the attempt is ${accepted ? 'accepted' : 'rejected'}`, async () => {
      const { connection, follows } = setup()
      let rejectRetry: ((error: Error) => void) | undefined
      let attempts = 0
      connection.follow({
        sessionId: SESSION,
        log: {
          ...memorySessionLog(),
          appendPage: async () => {
            attempts += 1
            if (attempts === 1) throw new Error('quota exceeded')
            await new Promise<void>((_resolve, reject) => {
              rejectRetry = reject
            })
          },
        },
      })
      await settle()
      follows[0]?.handlers.handleFrame(
        eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
      )
      await settle()
      await settle()
      expect(attempts).toBe(2)
      follows[0]?.handlers.handleFailure(502)
      connection.reconnect()
      await settle()
      expect(follows[1]?.input).toMatchObject({ writeFailures: 1 })
      rejectRetry?.(new Error('retry failed'))
      await settle()
      if (accepted) follows[1]?.handlers.handleFrame(READY)
      follows[1]?.handlers.handleFailure(502)
      connection.reconnect()
      await settle()
      expect(follows[2]?.input).toMatchObject({ writeFailures: accepted ? 1 : 2, degraded: true })
      follows[2]?.handlers.handleFrame(READY)
      follows[2]?.handlers.handleFailure(502)
      connection.reconnect()
      await settle()
      expect(follows[3]?.input).not.toHaveProperty('writeFailures')
    })
  }

  it('reports each failed write on reconnect, retaining degraded on a memory reopen', async () => {
    const { connection, follows } = setup()
    let attempts = 0
    const log = {
      ...memorySessionLog(),
      appendPage: async () => {
        attempts += 1
        throw new Error('quota exceeded')
      },
    }
    const followed = connection.follow({ sessionId: SESSION, log })
    await settle()
    follows[0]?.handlers.handleFrame(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
    )
    await settle()
    await settle()
    follows[0]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[1]?.input).toMatchObject({ writeFailures: 2, degraded: true })
    expect(attempts).toBe(2)
    follows[1]?.handlers.handleFrame(READY)
    followed.close()
    connection.follow({ sessionId: SESSION, log })
    await settle()
    expect(follows[2]?.input).toMatchObject({ cache: 'memory', degraded: true })
    expect(follows[2]?.input).not.toHaveProperty('writeFailures')
    expect(follows[2]?.input).not.toHaveProperty('skippedEvents')
  })

  it('reports a recovered single write failure once', async () => {
    const { connection, follows } = setup()
    const log = memorySessionLog()
    let attempts = 0
    const quota = Object.assign(new Error('quota'), { name: 'QuotaExceededError' })
    connection.follow({
      sessionId: SESSION,
      log: {
        ...log,
        appendPage: async (args) => {
          attempts += 1
          if (attempts === 1) throw quota
          await log.appendPage(args)
        },
      },
    })
    await settle()
    follows[0]?.handlers.handleFrame(
      eventsMessage({ id: 's1', events: mintUserEvents({ count: 1 }), live: true }),
    )
    await settle()
    await settle()
    follows[0]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[1]?.input).toMatchObject({
      writeFailures: 1,
      writeError: 'QuotaExceededError',
    })
    expect(follows[1]?.input).not.toHaveProperty('degraded')
    follows[1]?.handlers.handleFrame(READY)
    follows[1]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[2]?.input).not.toHaveProperty('writeFailures')
    expect(follows[2]?.input).not.toHaveProperty('writeError')
  })

  it('reports the hydration failure name once and keeps the message out', async () => {
    const { connection, follows } = setup()
    connection.follow({
      sessionId: SESSION,
      log: {
        ...memorySessionLog(),
        loadSnapshot: () =>
          Promise.reject(
            Object.assign(new Error('the snapshot was too large'), { name: 'DataCloneError' }),
          ),
      },
    })
    await settle()

    expect(follows[0]?.input).toMatchObject({ cache: 'failed', hydrateError: 'DataCloneError' })
    follows[0]?.handlers.handleFrame(READY)
    follows[0]?.handlers.handleFailure(502)
    connection.reconnect()
    await settle()
    expect(follows[1]?.input).not.toHaveProperty('hydrateError')
  })
})
