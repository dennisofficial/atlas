import { describe, expect, test } from 'bun:test'

import { isToolEvent, isToolFailure, isToolPart, toolEventOf } from '../index'
import { names, partOf, rowOf, samples } from './tool-parts-fixture'

describe('isToolPart', () => {
  for (const name of names) {
    test(`narrows a live ${name} part on its tool call and its shape`, () => {
      const sample = samples[name]
      expect(isToolPart(partOf({ name, input: sample.input, output: sample.output }), name)).toBe(
        true,
      )
      expect(
        isToolPart(
          partOf({ name, input: sample.input, output: sample.output, dynamic: true }),
          name,
        ),
      ).toBe(true)
    })
  }

  test('narrows the output-error state with its input', () => {
    const part = {
      type: 'tool-bash',
      toolCallId: 'c1',
      state: 'output-error',
      input: { command: 'ls' },
      errorText: 'exit 1',
    }
    expect(isToolPart(part, 'bash')).toBe(true)
    expect(isToolPart({ ...part, input: { path: 'a' } }, 'bash')).toBe(false)
  })

  test('refuses a right name with a wrong shape', () => {
    expect(
      isToolPart(
        { type: 'tool-bash', toolCallId: 'c1', state: 'input-available', input: 'x' },
        'bash',
      ),
    ).toBe(false)
    expect(
      isToolPart(
        {
          type: 'tool-read',
          toolCallId: 'c1',
          state: 'output-available',
          input: { path: 'a' },
          output: { nope: true },
        },
        'read',
      ),
    ).toBe(false)
  })

  test('refuses another tool, a missing call id and an unknown state', () => {
    expect(isToolPart(partOf({ name: 'bash', ...samples.bash }), 'read')).toBe(false)
    expect(
      isToolPart({ type: 'tool-bash', state: 'input-available', input: { command: 'ls' } }, 'bash'),
    ).toBe(false)
    expect(
      isToolPart(
        { type: 'tool-bash', toolCallId: 'c1', state: 'mostly-there', input: { command: 'ls' } },
        'bash',
      ),
    ).toBe(false)
  })

  test('accepts partial input only while it streams', () => {
    expect(
      isToolPart({ type: 'tool-bash', toolCallId: 'c1', state: 'input-streaming' }, 'bash'),
    ).toBe(true)
    expect(
      isToolPart(
        {
          type: 'tool-bash',
          toolCallId: 'c1',
          state: 'input-available',
          input: { command: '' },
        },
        'bash',
      ),
    ).toBe(false)
  })
})

describe('isToolEvent', () => {
  for (const name of names) {
    test(`narrows a stored ${name} call and result`, () => {
      const sample = samples[name]
      const called = rowOf({ type: 'tool-called', callId: 'c1', name, input: sample.input })
      const result = rowOf({ type: 'tool-result', callId: 'c1', name, output: sample.output })
      expect(isToolEvent(called, name)).toBe(true)
      expect(isToolEvent(result, name)).toBe(true)
      expect(isToolEvent({ type: 'event', event: called }, name)).toBe(false)
      expect(toolEventOf({ type: 'event', event: called } as unknown, name)).toBe(called as never)
    })
  }

  test('refuses a wrong name, a missing call id and a wrong shape', () => {
    const called = rowOf({
      type: 'tool-called',
      callId: 'c1',
      name: 'bash',
      input: { command: 'ls' },
    })
    expect(isToolEvent(called, 'read')).toBe(false)
    expect(
      isToolEvent(rowOf({ type: 'tool-called', name: 'bash', input: { command: 'ls' } }), 'bash'),
    ).toBe(false)
    expect(
      isToolEvent(
        rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', input: { path: 'a' } }),
        'bash',
      ),
    ).toBe(false)
    expect(
      isToolEvent(
        rowOf({ type: 'tool-result', callId: 'c1', name: 'read', output: { nope: 1 } }),
        'read',
      ),
    ).toBe(false)
  })

  test('separates a failed result from a successful one', () => {
    const failed = rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'bash',
      error: { message: 'exit 1' },
    })
    expect(isToolEvent(failed, 'bash')).toBe(false)
    expect(isToolFailure(failed, 'bash')).toBe(true)
    expect(toolEventOf({ type: 'event', event: failed } as unknown, 'bash')).toBe(failed as never)
  })
})
