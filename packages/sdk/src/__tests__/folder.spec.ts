import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgentFromFolder, loadAgentFolder } from '../folder'

const fixture = (...segments: readonly string[]): string =>
  join(import.meta.dir, 'folder-fixtures', ...segments)

const full = fixture('full')

const assembledOf = (model: ScriptedModel, index = 0): string =>
  JSON.stringify(model.requests[index]?.assembled ?? {})

const toolNamesOf = (model: ScriptedModel, index = 0): readonly string[] =>
  (model.requests[index]?.tools ?? []).map((declaration) => declaration.name)

const emptyWorkspace = async (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-folder-'))

describe('loadAgentFolder', () => {
  test('reads the agent config, instructions, tools, skills and connections', async () => {
    const folder = await loadAgentFolder(full)

    expect(folder.model).toBe('anthropic/claude-opus-4.5')
    expect(folder.providerOptions).toEqual({ gateway: { user: 'folder-fixture' } })
    expect(folder.systemPrompt).toContain('ROOT_RULES')
    expect(folder.systemPrompt?.indexOf('ROOT_RULES')).toBeLessThan(
      folder.systemPrompt?.indexOf('FIRST_RULES') ?? -1,
    )
    expect(folder.systemPrompt?.indexOf('FIRST_RULES')).toBeLessThan(
      folder.systemPrompt?.indexOf('EXTRA_RULES') ?? -1,
    )
    expect(folder.tools.map((definition) => definition.name)).toEqual(['clock', 'weather'])
    expect(folder.plugins.map((plugin) => plugin.name)).toEqual(['skills'])
    expect(folder.mcpServers).toEqual([
      {
        name: 'issues',
        transport: {
          kind: 'http',
          url: 'https://mcp.example.test/mcp',
          headers: { authorization: 'Bearer FIXTURE' },
        },
      },
    ])
  })

  test('reports a missing folder instead of an empty one', async () => {
    await expect(loadAgentFolder(fixture('absent'))).rejects.toThrow('does not exist')
  })

  test('names the module that has no usable default export', async () => {
    await expect(loadAgentFolder(fixture('broken-tool'))).rejects.toThrow('bad.ts')
  })

  test('rejects an agent config without a model', async () => {
    await expect(loadAgentFolder(fixture('broken-agent'))).rejects.toThrow('defineAgent')
  })

  test('a duplicate tool name names the file that defines it', async () => {
    const failure = await loadAgentFolder(fixture('duplicate-tools')).catch((error: Error) => error)

    expect((failure as Error).message).toContain('two.ts')
    expect((failure as Error).message).toContain('one.ts')
    expect((failure as Error).message).toContain('clock')
  })
})

describe('createAgentFromFolder', () => {
  test('runs the folder tools and prompt', async () => {
    const model = new ScriptedModel([{ text: 'done' }])
    const agent = await createAgentFromFolder(full, { model, analytics: false })
    await agent.send('go')

    expect(toolNamesOf(model)).toContain('weather')
    expect(toolNamesOf(model)).toContain('clock')
    expect(assembledOf(model)).toContain('ROOT_RULES')
  })

  test('executes a tool module and lists the folder skills', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'weather', input: { city: 'Paris' } }] },
      { text: 'sunny in Paris' },
    ])
    const agent = await createAgentFromFolder(full, { model, analytics: false })
    await agent.send('weather?')

    expect(JSON.stringify(await agent.history())).toContain('sunny')
    expect(assembledOf(model)).toContain('release')
  })

  test('lets an override win over the folder config', async () => {
    const model = new ScriptedModel([{ text: 'done' }])
    const agent = await createAgentFromFolder(full, {
      model,
      analytics: false,
      systemPrompt: 'OVERRIDE_RULES',
      tools: {
        lookup: tool({
          description: 'Look up.',
          inputSchema: z.object({ id: z.string() }),
          execute: async () => 'found',
        }),
      },
    })
    await agent.send('go')

    expect(assembledOf(model)).toContain('OVERRIDE_RULES')
    expect(assembledOf(model)).not.toContain('ROOT_RULES')
    expect(toolNamesOf(model)).toContain('lookup')
    expect(toolNamesOf(model)).toContain('weather')
  })

  test('needs a model from the folder or from the overrides', async () => {
    const directory = await emptyWorkspace()
    await expect(createAgentFromFolder(directory, { analytics: false })).rejects.toThrow(
      'no model override',
    )

    const model = new ScriptedModel([{ text: 'done' }])
    const agent = await createAgentFromFolder(directory, { model, analytics: false })
    expect((await agent.send('go')).status).toBe(ETurnStatus.Completed)
  })
})
