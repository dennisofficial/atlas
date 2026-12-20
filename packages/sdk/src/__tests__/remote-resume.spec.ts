import { describe, expect, test } from 'bun:test'
import type { RecordEvent } from '@dltech/atlas-core'

import { uiMessageStreamResponse } from '../index'
import { eventSource } from '../remote'
import type { RemoteStoredEvent } from '../remote/types'

const rowOf = (body: object): RecordEvent =>
  ({
    id: 'e1',
    seq: 1,
    threadId: 't1',
    runId: 'r1',
    depth: 0,
    at: '2026-12-20T00:00:00Z',
    epoch: 0,
    prevHash: 'h',
    ...body,
  }) as RecordEvent

const stored = (cursor: number, body: object): RemoteStoredEvent => ({
  cursor,
  event: rowOf(body) as never,
})

describe('resume a store-backed SSE stream', () => {
  test('eventSource reports each store cursor before it yields the event', async () => {
    const seen: number[] = []
    const rows = [
      stored(3, { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] }),
      stored(4, { type: 'assistant-said', parts: [{ type: 'text', text: 'two' }] }),
    ]
    const events: { type: string }[] = []
    for await (const event of eventSource({
      stored: rows,
      onCursor: (cursor) => seen.push(cursor),
    }))
      events.push(event)
    expect(seen).toEqual([3, 4])
    expect(events).toHaveLength(2)
  })

  test('the response writes the message start cursor as an SSE id on every frame', async () => {
    let cursor: number | undefined
    const rows = [stored(7, { type: 'assistant-said', parts: [{ type: 'text', text: 'hello' }] })]
    const response = uiMessageStreamResponse(
      eventSource({ stored: rows, onCursor: (value) => (cursor = value) }),
      { sseId: () => cursor },
    )
    expect(response.headers.get('content-type')).toBe('text/event-stream')
    const body = await response.text()
    const ids = body
      .split('\n\n')
      .filter((frame) => frame.includes('data: ') && !frame.includes('[DONE]'))
      .map((frame) => /^id: (.+)$/m.exec(frame)?.[1])
    expect(ids).toEqual(ids.map(() => '0'))
    expect(body).toContain('id: 0\ndata: ')
    expect(body).toContain('data: [DONE]')
  })

  test('a reconnect with Last-Event-ID resumes after that cursor', async () => {
    const lastEventId = '7'
    const seen: number[] = []
    const tail = async function* (after: number): AsyncGenerator<RemoteStoredEvent> {
      expect(after).toBe(Number(lastEventId))
      yield stored(8, { type: 'assistant-said', parts: [{ type: 'text', text: 'next' }] })
    }
    const events: { type: string }[] = []
    for await (const event of eventSource({
      after: Number(lastEventId),
      stored: [],
      live: tail,
      onCursor: (cursor) => seen.push(cursor),
    }))
      events.push(event)
    expect(seen).toEqual([8])
    expect(events).toHaveLength(1)
  })

  test('without a sseId the response keeps the AI SDK stream', async () => {
    const rows = [stored(1, { type: 'assistant-said', parts: [{ type: 'text', text: 'hi' }] })]
    const body = await uiMessageStreamResponse(eventSource({ stored: rows })).text()
    expect(body).not.toContain('id: 1')
    expect(body).toContain('data: ')
  })
})
