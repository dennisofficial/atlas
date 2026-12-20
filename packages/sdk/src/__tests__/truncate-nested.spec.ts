import { describe, expect, test } from 'bun:test'

import { truncatedEventOf, truncationOf } from '../truncate'
import type { RemoteEvent } from '../remote/types'

const rowOf = (seq: number, body: object): object => ({
  type: 'assistant-said',
  id: `e${seq}`,
  seq,
  threadId: 't1',
  runId: `r${seq}`,
  depth: 0,
  at: '2026-12-20T00:00:00Z',
  epoch: 0,
  prevHash: 'h',
  ...body,
})

const wide = (): Record<string, string> =>
  Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`f${i}`, 'x'.repeat(60_000)]))

describe('truncation keeps the identity of every envelope level', () => {
  test('a legacy store envelope keeps the nested tool row identity and output', () => {
    const event = {
      type: 'event',
      event: rowOf(7, { type: 'tool-result', callId: 'c1', name: 'read', output: wide() }),
    } as unknown as RemoteEvent
    const cut = truncatedEventOf(event, {}) as unknown as { event: Record<string, unknown> }
    expect(cut.event).toMatchObject({
      id: 'e7',
      seq: 7,
      type: 'tool-result',
      callId: 'c1',
      name: 'read',
    })
    expect(cut.event['output']).toBeDefined()
    expect(truncationOf(cut.event['output'])).toBeDefined()
  })

  test('a live chunk keeps its key and the tool-call identity, cutting only the input', () => {
    const event = {
      type: 'chunk',
      key: { runId: 'r1', step: 0, attempt: 0 },
      chunk: { type: 'tool-call', callId: 'c1', name: 'bash', input: wide() },
    } as unknown as RemoteEvent
    const cut = truncatedEventOf(event, {}) as unknown as {
      key: unknown
      chunk: Record<string, unknown>
    }
    expect(cut.key).toEqual({ runId: 'r1', step: 0, attempt: 0 })
    expect(cut.chunk).toMatchObject({ type: 'tool-call', callId: 'c1', name: 'bash' })
    expect(cut.chunk['input']).toBeDefined()
    expect(truncationOf(cut.chunk['input'])).toBeDefined()
  })

  test('a tool row inside an array of parts keeps each part type', () => {
    const event = rowOf(8, {
      parts: [
        { type: 'text', text: 'x'.repeat(120_000) },
        { type: 'tool', callId: 'c2', name: 'bash', input: wide() },
      ],
    }) as RemoteEvent
    const cut = truncatedEventOf(event, {}) as unknown as {
      parts: Record<string, unknown>[]
    }
    expect(cut.parts[0]).toMatchObject({ type: 'text' })
    expect(cut.parts[1]).toMatchObject({ type: 'tool', callId: 'c2', name: 'bash' })
    expect(cut.parts[1]?.['input']).toBeDefined()
  })

  test('an event under the size limit is returned as it is', () => {
    const event = rowOf(9, { type: 'assistant-said', parts: [{ type: 'text', text: 'hi' }] })
    expect(truncatedEventOf(event as RemoteEvent, {})).toEqual(event as RemoteEvent)
  })

  test('a type field inside a tool payload does not exempt its strings or keys', () => {
    const output = {
      type: 'customer-record',
      name: 'x'.repeat(80 * 1024),
      ...Object.fromEntries(Array.from({ length: 1100 }, (_, i) => [`field${i}`, i])),
    }
    const event = rowOf(10, { type: 'tool-result', callId: 'c1', name: 'custom', output })
    const cut = truncatedEventOf(event as RemoteEvent, {}) as unknown as {
      output: Record<string, unknown>
    }
    expect(truncationOf(cut.output['name'])).toBeDefined()
    expect(truncationOf(cut.output)).toBeDefined()
    expect(cut.output['type']).toBe('customer-record')
  })

  test('truncating the same row twice gives the same bytes', () => {
    const event = rowOf(11, { type: 'tool-result', callId: 'c1', name: 'custom', output: wide() })
    const once = truncatedEventOf(event as RemoteEvent, {})
    const twice = truncatedEventOf(once, {})
    expect(twice).toEqual(once)
  })
})
