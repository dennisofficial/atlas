import { describe, expect, test } from 'bun:test'

import type { RemoteEvent } from '../remote/types'
import { isTruncated, truncationOf, truncatedEventOf } from '../truncate'

const rowOf = (body: object): RemoteEvent =>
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
  }) as unknown as RemoteEvent

describe('event truncation keeps the event root', () => {
  test('a wide payload keeps its type, ids, tool name and a cut output', () => {
    const row = rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'read',
      output: Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => [`field${index}`, 'x'.repeat(60 * 1024)]),
      ),
    })
    const cut = truncatedEventOf(row, {})
    expect(cut).toMatchObject({ type: 'tool-result', id: 'e1', seq: 1, callId: 'c1', name: 'read' })
    expect(cut).toHaveProperty('output')
    expect(isTruncated((cut as { output?: unknown }).output)).toBe(true)
  })

  test('truncating the same row twice gives the same bytes', () => {
    const row = rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'read',
      output: 'x'.repeat(400000),
    })
    expect(JSON.stringify(truncatedEventOf(row, {}))).toBe(
      JSON.stringify(truncatedEventOf(row, {})),
    )
  })

  test('a whole cut array field reports its original size', () => {
    const value = Array.from({ length: 1001 }, (_, index) => index)
    const cut = truncatedEventOf(
      rowOf({ type: 'tool-result', callId: 'c1', name: 'read', output: value }),
      {
        maxStringBytes: 64 * 1024,
        maxEventBytes: 1024 * 1024,
      },
    )
    const output = (cut as { output?: unknown }).output
    expect(isTruncated(output)).toBe(true)
    expect(truncationOf(output)).toBe(new TextEncoder().encode(JSON.stringify(value)).byteLength)
  })
})
