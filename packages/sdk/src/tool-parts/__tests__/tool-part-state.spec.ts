import { describe, expect, test } from 'bun:test'

import { isToolPart } from '../guards'

const bashPart = (state: string, extra: Record<string, unknown>) => ({
  type: 'tool-bash',
  toolCallId: 'call_1_0',
  state,
  input: { command: 'bun test', description: 'run the tests' },
  ...extra,
})

const output = {
  command: 'bun test',
  description: 'run the tests',
  exitCode: 0,
  stdout: 'ok',
  stderr: '',
  truncated: false,
  timedOut: false,
}

describe('isToolPart with a state option', () => {
  test('a completed bash call reads its input and its exit code with no cast', () => {
    const part: unknown = bashPart('output-available', { output })

    if (!isToolPart(part, 'bash', { state: 'output-available' })) throw new Error('not a bash part')

    expect(part.input.command).toBe('bun test')
    expect(part.output.exitCode).toBe(0)
  })

  test('the state option rejects a part in another state', () => {
    const part: unknown = bashPart('input-available', {})

    expect(isToolPart(part, 'bash', { state: 'output-available' })).toBe(false)
    expect(isToolPart(part, 'bash')).toBe(true)
  })

  test('a still-running output is not a bash part, because this SDK runs in the foreground', () => {
    const part: unknown = bashPart('output-available', {
      output: {
        command: 'bun test',
        description: 'run the tests',
        shellId: 'sh1',
        backgrounded: true,
      },
    })

    expect(isToolPart(part, 'bash', { state: 'output-available' })).toBe(false)
  })

  test('a part that is still streaming keeps a partial input', () => {
    const part: unknown = {
      type: 'dynamic-tool',
      toolName: 'bash',
      toolCallId: 'call_1_0',
      state: 'input-streaming',
      input: { command: 'bun' },
    }

    if (!isToolPart(part, 'bash', { state: 'input-streaming' })) throw new Error('not a bash part')

    expect(part.input?.command).toBe('bun')
  })
})
