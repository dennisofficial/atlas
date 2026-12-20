import { describe, expect, test } from 'bun:test'

import { isToolEvent, isToolPart } from '../guards'

const envelopeOf = (seq: number): Record<string, unknown> => ({
  type: 'tool-result',
  id: `e${seq}`,
  seq,
  threadId: 't1',
  runId: 'r1',
  depth: 0,
  at: '2026-12-20T00:00:00Z',
  epoch: 0,
  prevHash: 'h',
})

describe('the model text carrier is validated before an output is narrowed', () => {
  test('a read output with a non-string modelText is not a tool part', () => {
    const output = { path: '/notes', lines: 1, truncated: false, modelText: 123 }
    const part: unknown = {
      type: 'tool-read',
      toolCallId: 'c1',
      state: 'output-available',
      input: { path: '/notes' },
      output,
    }
    expect(isToolPart(part, 'read')).toBe(false)
  })

  test('a stored read result with a non-string modelText is not a tool event', () => {
    const output = { path: '/notes', lines: 1, truncated: false, modelText: 123 }
    const row: unknown = { ...envelopeOf(7), callId: 'c1', name: 'read', output }
    expect(isToolEvent(row, 'read')).toBe(false)
  })

  test('a string modelText keeps the part and the result valid', () => {
    const output = { path: '/notes', lines: 1, truncated: false, modelText: '1\talpha' }
    const part: unknown = {
      type: 'tool-read',
      toolCallId: 'c1',
      state: 'output-available',
      input: { path: '/notes' },
      output,
    }
    const row: unknown = { ...envelopeOf(7), callId: 'c1', name: 'read', output }
    expect(isToolPart(part, 'read')).toBe(true)
    expect(isToolEvent(row, 'read')).toBe(true)
  })
})
