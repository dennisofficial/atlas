import { describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { bashTool } from '../prebuilt/bash'
import { fileTools } from '../prebuilt/file-tools'
import { createSandbox } from '../sandbox/handle'
import { local } from '../sandbox/local'
import { sandboxTools } from '../sandbox/tools'

const run = (tool: unknown, input: unknown): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined })
}

const workspace = async (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-sandbox-local-'))

describe('local sandbox', () => {
  test('bashTool runs commands through the connection', async () => {
    const root = await workspace()
    const sandbox = createSandbox({ provider: local({ workspaceRoot: root }), sessionId: 'local' })
    const { bash } = bashTool({ sandbox })

    const output = await run(bash, { command: 'pwd && echo hello' })

    expect(String(output)).toContain(root)
    expect(String(output)).toContain('hello')
    expect(String(output)).toContain('exit code 0')
  })

  test('fileTools read, write, edit and glob through the sandbox', async () => {
    const root = await workspace()
    await writeFile(join(root, 'notes.txt'), 'one\ntwo\n', 'utf8')
    const sandbox = createSandbox({ provider: local({ workspaceRoot: root }), sessionId: 'local' })
    const tools = fileTools({ sandbox })

    expect(await run(tools['read'], { path: 'notes.txt' })).toBe('1\tone\n2\ttwo\n3\t')
    await run(tools['write'], { path: 'nested/made.txt', content: 'made' })
    await run(tools['edit'], { path: 'notes.txt', oldString: 'two', newString: 'three' })

    expect(await readFile(join(root, 'nested/made.txt'), 'utf8')).toBe('made')
    expect(await readFile(join(root, 'notes.txt'), 'utf8')).toBe('one\nthree\n')
    expect(String(await run(tools['glob'], { pattern: '**/*.txt' }))).toContain('nested/made.txt')
  })

  test('sandboxTools returns bash and every file tool', () => {
    const tools = sandboxTools({ sandbox: local({ workspaceRoot: process.cwd() }) })

    expect(Object.keys(tools).sort()).toEqual(['bash', 'edit', 'glob', 'grep', 'read', 'write'])
  })

  test('createAgent adds the tools and runs them through the sandbox', async () => {
    const root = await workspace()
    const model = new ScriptedModel([
      { calls: [{ callId: 'w1', name: 'write', input: { path: 'out.txt', content: 'written' } }] },
      { calls: [{ callId: 'r1', name: 'read', input: { path: 'out.txt' } }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, sandbox: local({ workspaceRoot: root }), cwd: root })

    const outcome = await agent.send('write then read')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(await readFile(join(root, 'out.txt'), 'utf8')).toBe('written')
  })

  test('a path that escapes the sandbox root is refused', async () => {
    const root = await workspace()
    const sandbox = createSandbox({ provider: local({ workspaceRoot: root }), sessionId: 'local' })
    const tools = fileTools({ sandbox })

    await expect(run(tools['read'], { path: '../outside.txt' })).rejects.toThrow('outside')
  })
})
