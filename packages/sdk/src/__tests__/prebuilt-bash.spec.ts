import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { bashTool } from '../prebuilt/bash'

const run = (tool: unknown, input: unknown, signal?: AbortSignal): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined, abortSignal: signal })
}

const workspace = async (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-bash-'))

describe('bashTool', () => {
  test('runs a command and reports its exit code and output', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const output = await run(bash, { command: 'echo hello' })

    expect(String(output)).toContain('exit code 0')
    expect(String(output)).toContain('hello')
  })

  test('a failing command reports its non-zero exit code', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const output = await run(bash, { command: 'exit 3' })

    expect(String(output)).toContain('exit code 3')
  })

  test('the abort signal kills the process', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })
    const controller = new AbortController()
    const pending = run(bash, { command: 'sleep 30' }, controller.signal)
    controller.abort()

    await expect(pending).rejects.toThrow('aborted')
  })
})
