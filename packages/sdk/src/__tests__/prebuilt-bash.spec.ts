import { describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp } from 'node:fs/promises'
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
  test('runs a command and returns its output', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const output = await run(bash, { command: 'echo hello' })

    expect(String(output)).toContain('hello')
  })

  test('a failing command reports its non-zero exit code', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const output = await run(bash, { command: 'exit 3' })

    expect(String(output)).toContain('3')
  })

  test('the abort signal kills the process', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })
    const controller = new AbortController()
    const pending = run(bash, { command: 'sleep 30' }, controller.signal)
    controller.abort()

    await expect(pending).rejects.toThrow()
  })

  test('a timed-out command points at timeoutMs, not a background shell', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const output = String(await run(bash, { command: 'sleep 5', timeoutMs: 50 }))

    expect(output).toContain('timeout')
    expect(output).toContain('timeoutMs')
    expect(output).not.toContain('background')
  })

  test('a no-op command is not refused', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const output = String(await run(bash, { command: 'true' }))

    expect(output).not.toContain('does nothing')
  })

  test('a relative workdir resolves against the tool cwd', async () => {
    const cwd = await workspace()
    const inside = join(cwd, 'inside')
    await mkdir(inside, { recursive: true })
    const { bash } = bashTool({ cwd })

    const output = String(await run(bash, { command: 'pwd', workdir: 'inside' }))

    expect(output).toContain(inside)
  })

  test('a missing workdir is named, not a silent exit', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const failure: unknown = await run(bash, { command: 'pwd', workdir: 'nope' }).catch(
      (error: unknown) => error,
    )

    expect((failure as Error).message).toContain('nope')
    expect((failure as Error).message).toContain('does not exist')
  })

  test('a workdir outside the tool cwd is named', async () => {
    const cwd = await workspace()
    const { bash } = bashTool({ cwd })

    const failure: unknown = await run(bash, { command: 'pwd', workdir: '/tmp' }).catch(
      (error: unknown) => error,
    )

    expect((failure as Error).message).toContain('/tmp')
    expect((failure as Error).message).toContain('outside')
  })

  test('the model-facing schema has no background or input field', async () => {
    const schema = (bashTool({ cwd: await workspace() })['bash'] as { inputSchema: unknown })
      .inputSchema as { shape?: Record<string, unknown> }

    expect(schema.shape?.['background']).toBeUndefined()
    expect(schema.shape?.['input']).toBeUndefined()
  })
})
