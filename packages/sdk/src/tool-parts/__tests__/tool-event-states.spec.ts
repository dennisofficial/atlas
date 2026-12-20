import { describe, expect, test } from 'bun:test'
import type { RecordEvent } from '@dltech/atlas-core'

import { isToolEvent, isToolFailure, isToolPart, toolEventOf } from '..'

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

describe('tool guards describe the value they accept', () => {
  test('a failed result does not promise an output', () => {
    const failed: unknown = rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'read',
      error: { message: 'read failed' },
    })
    expect(isToolEvent(failed, 'read')).toBe(false)
    expect(isToolFailure(failed, 'read')).toBe(true)
  })

  test('a wrapped row is read through the wrapper reader', () => {
    const row = rowOf({ type: 'tool-called', name: 'read', callId: 'c1', input: { path: '/x' } })
    const value: unknown = { type: 'event', event: row }
    expect(isToolEvent(value, 'read')).toBe(false)
    expect(toolEventOf(value, 'read')).toBe(row as never)
  })

  test('a defaulted field is normalised before the narrowed type promises it', () => {
    const called = rowOf({
      type: 'tool-called',
      name: 'web_search',
      callId: 'c1',
      input: { query: 'SDK documentation' },
    })
    expect(isToolEvent(called, 'web_search')).toBe(true)
    if (!isToolEvent(called, 'web_search') || called.type !== 'tool-called')
      throw new Error('no row')
    expect(typeof called.input.count).toBe('number')
  })

  test('a streaming part validates the fields it already carries', () => {
    expect(
      isToolPart(
        {
          type: 'dynamic-tool',
          toolName: 'bash',
          toolCallId: 'c1',
          state: 'input-streaming',
          input: { command: 123 },
        },
        'bash',
      ),
    ).toBe(false)
  })

  test('an approval state must carry an approval id', () => {
    const value: unknown = {
      type: 'dynamic-tool',
      toolName: 'read',
      toolCallId: 'c1',
      state: 'approval-requested',
      input: { path: '/x' },
    }
    const approved: unknown = {
      type: 'dynamic-tool',
      toolName: 'read',
      toolCallId: 'c1',
      state: 'approval-requested',
      input: { path: '/x' },
      approval: { id: 'a1' },
    }
    expect(isToolPart(value, 'read')).toBe(false)
    expect(isToolPart(approved, 'read')).toBe(true)
  })
})
