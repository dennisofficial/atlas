import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { httpEventSink } from '../remote/sink'

import { nextBatch, queueOf, row, turnEnd } from './remote-fixture'

describe('httpEventSink', () => {
  test('posts ordered batches that the handler stores once', async () => {
    const batches = queueOf<{ seq: number; events: AgentEvent[] }>()

    const received = Bun.serve({
      port: 0,
      async fetch(request) {
        batches.push((await request.json()) as { seq: number; events: AgentEvent[] })
        return new Response(null, { status: 204 })
      },
    })
    const sink = httpEventSink({
      url: `http://127.0.0.1:${String(received.port)}/events`,
      streamId: 'thread-1',
      intervalMs: 1,
    })
    sink.push(row({ seq: 1, text: 'one' }))
    sink.push(row({ seq: 2, text: 'two' }))
    await sink.close()
    received.stop(true)

    const first = await nextBatch(batches)
    expect(first.seq).toBe(0)
    expect(first.events).toHaveLength(2)
    expect(sink.stats().batches).toBe(1)
  })

  test('a retry sends the same batch number once more', async () => {
    const seen: number[] = []
    let failures = 2
    const received = Bun.serve({
      port: 0,
      async fetch(request) {
        const body = (await request.json()) as { seq: number }
        seen.push(body.seq)
        if (failures > 0) {
          failures -= 1
          return new Response(null, { status: 503 })
        }
        return new Response(null, { status: 204 })
      },
    })
    const sink = httpEventSink({
      url: `http://127.0.0.1:${String(received.port)}/events`,
      streamId: 'thread-1',
      retries: 3,
      retryDelayMs: 1,
      intervalMs: 1,
    })
    sink.push(turnEnd)
    await sink.close()
    received.stop(true)

    expect(seen).toEqual([0, 0, 0])
    expect(sink.stats()).toMatchObject({ batches: 1, failed: 0, events: 1 })
  })

  test('bounds the buffer and counts what it drops', async () => {
    const sink = httpEventSink({
      url: 'http://127.0.0.1:1/events',
      streamId: 'thread-1',
      maxBufferBytes: 8,
      retries: 0,
      intervalMs: 1,
    })
    for (let index = 0; index < 20; index += 1) sink.push(row({ seq: index + 1, text: 'x' }))
    await sink.close()
    expect(sink.stats().dropped).toBeGreaterThan(0)
  })
})
