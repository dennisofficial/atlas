import { describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { createAgent } from '../index'
import { bashTool } from '../prebuilt/bash'
import { fileTools } from '../prebuilt/file-tools'
import { createSandboxSession } from '../sandbox/handle'
import { local } from '../sandbox/local'
import { sandboxTools } from '../sandbox/tools'

const run = (tool: unknown, input: unknown): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined })
}

const workspace = async (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-sandbox-local-'))

const probeSchema = z.object({}).strict()

class SandboxProbe extends SchemaTool<typeof probeSchema> {
  readonly name = 'sandbox_probe'
  readonly description = 'Reads the sandbox from the tool context.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = probeSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run({ sandbox }: ToolRun<typeof probeSchema>): Promise<ToolOutcome> {
    if (sandbox === undefined) return { ok: false, reason: 'no sandbox in the tool context' }
    const files = await sandbox.files()
    const root = await sandbox.workspaceRoot()
    const entries = await files.readDirectory({ path: root })
    return { ok: true, output: entries.length, modelText: `entries ${entries.length}` }
  }
}

describe('local sandbox', () => {
  test('bashTool runs commands in cwd without a sandbox', async () => {
    const root = await workspace()
    const { bash } = bashTool({ cwd: root })

    const output = await run(bash, { command: 'pwd && echo hello' })

    expect(String(output)).toContain(root)
    expect(String(output)).toContain('hello')
  })

  test('bashTool without a sandbox inherits the process environment', async () => {
    const root = await workspace()
    process.env.ATLAS_SDK_LOCAL_MARKER = 'visible'
    const { bash } = bashTool({ cwd: root })

    const output = await run(bash, { command: 'printenv ATLAS_SDK_LOCAL_MARKER' })

    expect(String(output)).toContain('visible')
    delete process.env.ATLAS_SDK_LOCAL_MARKER
  })

  test('fileTools accept a sandbox provider, not only a session', async () => {
    const root = await workspace()
    await writeFile(join(root, 'provider.txt'), 'from provider', 'utf8')
    const tools = fileTools({ sandbox: local({ workspaceRoot: root }) })

    expect(String(await run(tools['read'], { path: 'provider.txt' }))).toContain('from provider')
  })

  test('bashTool accepts a sandbox provider, not only a session', async () => {
    const root = await workspace()
    const { bash } = bashTool({ sandbox: local({ workspaceRoot: root }) })

    const output = String(await run(bash, { command: 'pwd' }))

    expect(output).toContain(root)
  })

  test('bashTool runs commands through a sandbox session', async () => {
    const root = await workspace()
    const sandbox = createSandboxSession({
      provider: local(),
      sessionId: 'local',
      workspaceDirectory: root,
    })
    const { bash } = bashTool({ sandbox })

    const output = await run(bash, { command: 'echo sandboxed' })

    expect(String(output)).toContain('sandboxed')
  })

  test('fileTools read, write, edit and glob through the sandbox', async () => {
    const root = await workspace()
    await writeFile(join(root, 'notes.txt'), 'one\ntwo\n', 'utf8')
    const sandbox = createSandboxSession({
      provider: local(),
      sessionId: 'local',
      workspaceDirectory: root,
    })
    const tools = fileTools({ sandbox })

    expect(String(await run(tools['read'], { path: 'notes.txt' }))).toContain('two')
    await run(tools['write'], { path: 'nested/made.txt', content: 'made' })
    await run(tools['edit'], { path: 'notes.txt', oldString: 'two', newString: 'three' })

    expect(await readFile(join(root, 'nested/made.txt'), 'utf8')).toBe('made')
    expect(await readFile(join(root, 'notes.txt'), 'utf8')).toContain('three')
    expect(String(await run(tools['glob'], { pattern: '**/*.txt' }))).toContain('nested/made.txt')
  })

  test('sandboxTools returns the shared tool names', () => {
    const tools = sandboxTools({ sandbox: local() })

    expect(Object.keys(tools).sort()).toEqual([
      'bash',
      'edit',
      'glob',
      'grep',
      'multi_edit',
      'read',
      'write',
    ])
  })

  test('createAgent adds the tools and runs them through the sandbox', async () => {
    const root = await workspace()
    const model = new ScriptedModel([
      {
        calls: [
          {
            callId: 'w1',
            name: 'write',
            input: { path: join(root, 'out.txt'), content: 'written' },
          },
        ],
      },
      { calls: [{ callId: 'r1', name: 'read', input: { path: join(root, 'out.txt') } }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, sandbox: local(), cwd: root })

    const outcome = await agent.send('write then read')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(await readFile(join(root, 'out.txt'), 'utf8')).toBe('written')
  })

  test('a custom tool reads the sandbox from its context', async () => {
    const root = await workspace()
    const model = new ScriptedModel([
      { calls: [{ callId: 'p1', name: 'sandbox_probe', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, sandbox: local(), cwd: root, tools: [new SandboxProbe()] })

    const outcome = await agent.send('probe')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(String(outcome.text)).toContain('done')
  })

  test('a path that escapes the sandbox root is refused', async () => {
    const root = await workspace()
    const sandbox = createSandboxSession({
      provider: local(),
      sessionId: 'local',
      workspaceDirectory: root,
    })
    const tools = fileTools({ sandbox })

    const outcome = await run(tools['read'], { path: '../outside.txt' }).catch(
      (error: Error) => error,
    )
    expect(outcome instanceof Error ? outcome.message : String(outcome)).toContain('outside')
  })
})
