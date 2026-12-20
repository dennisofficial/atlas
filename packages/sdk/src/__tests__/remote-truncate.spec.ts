import { describe, expect, test } from 'bun:test'
import type { RecordEvent } from '@dltech/atlas-core'

import { EAgentStatus } from '../lifecycle'
import { MAX_BATCH_BYTES } from '../remote/http'
import { truncatedEventOf } from '../truncate'
import { isTruncated, truncationOf } from '../remote/index'
import { durableEventSink } from '../remote/durable-sink'
import { httpEventSink, type HttpEventSinkOptions } from '../remote/sink'
import type { DurableLogRow, RemoteBatch, RemoteEvent } from '../remote/types'
import type { Agent } from '../types'
import { restoreChat } from '../vercel/chat'
import { uiMessagesOf } from '../vercel/messages'
import { toUIMessageStream } from '../vercel/ui-stream'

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

const escapedBytesOf = (value: string): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength

const sentEventsOf = async (
  events: readonly RecordEvent[],
  options: Partial<HttpEventSinkOptions> = {},
): Promise<RemoteEvent[]> => {
  const sent: RemoteEvent[] = []
  const sink = httpEventSink({
    url: 'http://app.test/events',
    streamId: 't1',
    retries: 0,
    intervalMs: 0,
    maxBufferBytes: 4 * 1024 * 1024,
    fetch: async (_url, init) => {
      const batch = JSON.parse(String(init?.body ?? '{}')) as RemoteBatch
      sent.push(...batch.events)
      return new Response(null, { status: 200 })
    },
    ...options,
  })
  for (const event of events) sink.push(event as unknown as { type: string })
  await sink.close()
  return sent
}

const logRowsOf = async (
  rows: readonly DurableLogRow[],
  options: { maxStringBytes?: number; maxEventBytes?: number } = {},
): Promise<RemoteEvent[]> => {
  const sent: RemoteEvent[] = []
  const sink = durableEventSink({
    url: 'http://app.test/events',
    streamId: 't1',
    agent: { history: async () => rows },
    intervalMs: 0,
    closeTimeoutMs: 200,
    fetch: async (_url, init) => {
      const batch = JSON.parse(String(init?.body ?? '{}')) as RemoteBatch
      sent.push(...batch.events)
      return new Response(null, { status: 200 })
    },
    ...options,
  })
  await sink.flush()
  await sink.close({ timeoutMs: 200 })
  return sent
}

const deepValueOf = (levels: number): Record<string, unknown> => {
  let value: Record<string, unknown> = { leaf: 'done' }
  for (let level = 0; level < levels; level += 1) value = { child: value }
  return value
}

const agentOfRows = (rows: readonly RecordEvent[]): Agent =>
  ({
    snapshot: async () => ({
      status: { status: EAgentStatus.Completed, pendingInputs: 0 },
      rows,
    }),
  }) as unknown as Agent

describe('a sink cuts an event to fit the receiver', () => {
  test('cuts a long string by escaped JSON bytes and records the original size', async () => {
    const text = 'né'.repeat(400)
    const [event] = await sentEventsOf([rowOf({ type: 'assistant-said', text })], {
      maxStringBytes: 128,
    })
    const sent = (event as unknown as { text: string }).text

    expect(escapedBytesOf(sent)).toBeLessThanOrEqual(128)
    expect(isTruncated(sent)).toBe(true)
    expect(truncationOf(sent)).toBe(escapedBytesOf(text))
    expect(sent.startsWith('né')).toBe(true)
  })

  test('leaves a string under the limit alone', async () => {
    const [event] = await sentEventsOf([rowOf({ type: 'assistant-said', text: 'short' })])
    expect((event as unknown as { text: string }).text).toBe('short')
    expect(isTruncated((event as unknown as { text: string }).text)).toBe(false)
  })

  test('appends one item marker to a long array', async () => {
    const parts = Array.from({ length: 1500 }, () => ({ type: 'text', text: 'x' }))
    const [event] = await sentEventsOf([rowOf({ type: 'assistant-said', parts })])
    const sent = (event as unknown as { parts: unknown[] }).parts

    expect(sent).toHaveLength(1001)
    expect(isTruncated(sent.at(-1))).toBe(true)
    expect(truncationOf(sent.at(-1))).toBe(
      new TextEncoder().encode(JSON.stringify(parts)).byteLength,
    )
  })

  test('marks an object whose keys were cut with one marker key', async () => {
    const output = Object.fromEntries(
      Array.from({ length: 1200 }, (_, index) => [`k${String(index)}`, index]),
    )
    const [event] = await sentEventsOf([
      rowOf({ type: 'tool-result', callId: 'c1', name: 'bash', output }),
    ])
    const sent = (event as unknown as { output: Record<string, unknown> }).output

    expect(isTruncated(sent)).toBe(true)
    expect(truncationOf(sent)).toBe(new TextEncoder().encode(JSON.stringify(output)).byteLength)
  })

  test('replaces a value deeper than the cap with one depth marker', async () => {
    const [event] = await sentEventsOf([
      rowOf({ type: 'tool-result', callId: 'c1', name: 'bash', output: deepValueOf(40) }),
    ])
    let value: unknown = (event as unknown as { output: unknown }).output
    for (let level = 0; level < 40 && !isTruncated(value); level += 1)
      value = (value as Record<string, unknown>)['child']

    expect(isTruncated(value)).toBe(true)
    expect(truncationOf(value)).toBeGreaterThan(0)
  })

  test('a depth cut answers from the object that contains it', async () => {
    const original = deepValueOf(40)
    const [event] = await sentEventsOf([
      rowOf({ type: 'tool-result', callId: 'c1', name: 'bash', output: original }),
    ])
    const output = (event as unknown as { output: unknown }).output

    expect(isTruncated(output)).toBe(true)
    expect(truncationOf(output)).toBeGreaterThan(0)
  })

  test('a nested cut adds to the object that holds two of them', async () => {
    const output = { left: deepValueOf(40), right: deepValueOf(40) }
    const [event] = await sentEventsOf([
      rowOf({ type: 'tool-result', callId: 'c1', name: 'bash', output }),
    ])
    const sent = (event as unknown as { output: unknown }).output

    expect(isTruncated(sent)).toBe(true)
    expect(truncationOf(sent)).toBe((truncationOf((sent as { left: unknown }).left) ?? 0) * 2)
  })

  test('cuts after the redactor, so a redaction cannot erase the marker', async () => {
    const text = 'a'.repeat(400)
    const [event] = await sentEventsOf([rowOf({ type: 'assistant-said', text })], {
      maxStringBytes: 128,
      redact: (value) => (typeof value === 'string' ? value.replaceAll('\u2026', '?') : value),
    })
    const sent = (event as unknown as { text: string }).text

    expect(sent).toContain('\u2026 [truncated:')
    expect(isTruncated(sent)).toBe(true)
  })

  test('cuts an event under maxEventBytes', async () => {
    const text = Object.fromEntries(
      Array.from({ length: 20 }, (_, index) => [`f${String(index)}`, 'b'.repeat(500)]),
    )
    const [event] = await sentEventsOf(
      [rowOf({ type: 'tool-result', callId: 'c1', name: 'bash', output: text })],
      {
        maxStringBytes: 100_000,
        maxEventBytes: 2000,
      },
    )

    expect(new TextEncoder().encode(JSON.stringify(event)).byteLength).toBeLessThanOrEqual(2000)
    expect(JSON.stringify(event)).toContain('\u2026 [truncated:')
  })

  test('keeps a default event under the receiver body limit', async () => {
    const text = 'z'.repeat(400 * 1024)
    const events = await sentEventsOf([rowOf({ type: 'assistant-said', text })])
    const [event] = events

    expect(event).toBeDefined()
    expect(new TextEncoder().encode(JSON.stringify(event)).byteLength).toBeLessThan(MAX_BATCH_BYTES)
    expect(isTruncated((event as unknown as { text: string }).text)).toBe(true)
  })
})

describe('the durable sink cuts the rows it sends', () => {
  test('cuts a long stored row before it plans the batch', async () => {
    const row = rowOf({ type: 'assistant-said', text: 'q'.repeat(400) })
    const events = await logRowsOf([row], { maxStringBytes: 100 })
    const [event] = events.filter((item) => item.type === 'assistant-said')

    expect(event).toBeDefined()
    expect(isTruncated((event as unknown as { text: string }).text)).toBe(true)
  })

  test('still marks a row that truncation cannot fit, with its seq', async () => {
    const row = rowOf({ type: 'assistant-said', text: 'w'.repeat(600 * 1024) })
    const events = await logRowsOf([row], {
      maxStringBytes: 10 * 1024 * 1024,
      maxEventBytes: 10 * 1024 * 1024,
    })
    const marker = events.find((event) => event.type === 'stream-error')

    expect(marker).toMatchObject({ id: 'oversized:e1', dropped: 1 })
    expect(marker?.seq).toBe(1)
  })
})

describe('readers render a truncated field without crashing', () => {
  const textMarker = '\u2026 [truncated: 4096 bytes]'
  const rows: readonly RecordEvent[] = [
    rowOf({ type: 'assistant-said', parts: [{ type: 'text', text: textMarker }] }),
    rowOf({
      type: 'tool-called',
      callId: 'c1',
      name: 'bash',
      ordinal: 0,
      input: { command: textMarker },
    }),
    rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'bash',
      output: { $truncated: '\u2026 [truncated: 8192 bytes, 1/40 keys]' },
    }),
  ]

  test('uiMessagesOf returns the message text as it was stored', async () => {
    const messages = await uiMessagesOf(rows, { includeToolInputs: true, includeToolResults: true })
    expect(messages[0]?.parts[0]).toEqual({ type: 'text', text: textMarker, state: 'done' })
  })

  test('restoreChat projects the same rows', async () => {
    const restored = await restoreChat({
      agent: agentOfRows(rows),
      includeToolInputs: true,
      includeToolResults: true,
    })
    expect(JSON.stringify(restored)).toContain('\u2026 [truncated:')
  })

  test('the live UI stream emits every chunk', async () => {
    const chunks: string[] = []
    const reader = toUIMessageStream(rows, { includeToolInputs: true }).getReader()
    for (;;) {
      const next = await reader.read()
      if (next.done === true) break
      chunks.push(JSON.stringify(next.value))
    }
    expect(chunks.join('\n')).toContain('\u2026 [truncated:')
  })
})

describe('a user key that looks like a marker does not hide a real cut', () => {
  test('an ordinary $truncated string keeps the nested marker visible', () => {
    const row = truncatedEventOf(
      rowOf({
        type: 'tool-result',
        callId: 'c1',
        name: 'bash',
        output: { $truncated: 'normal', data: 'x'.repeat(1000) },
      }) as unknown as RemoteEvent,
      { maxStringBytes: 100 },
    )
    const output = (row as unknown as { output: unknown }).output
    expect(truncationOf(output)).toBeDefined()
    expect(isTruncated(output)).toBe(true)
  })
})
