import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import { createMCPClient } from '@ai-sdk/mcp'
import { EToolEffect, type PromptContext } from '@dltech/atlas-core'

import { mcpPlugin, type McpPlugin } from '../mcp'
import { startHttpFixture, type HttpFixture } from './mcp-http-server'
import { invoke, toolNamed } from './mcp-invocation'

const TOKEN = 'adopt-token'

const headers = { authorization: `Bearer ${TOKEN}` }

const clientOf = (fixture: HttpFixture) =>
  createMCPClient({
    transport: { type: 'http', url: fixture.url, headers },
    protocolVersionDiscovery: false,
  })

const promptsTextOf = (plugin: McpPlugin): string =>
  plugin.pod.prompts
    .map((fragment) => fragment.text(undefined as unknown as PromptContext))
    .join('\n')

let fixture: HttpFixture

beforeAll(async () => {
  fixture = await startHttpFixture(TOKEN)
})

afterAll(async () => {
  await fixture.close()
})

describe('mcpPlugin with a client you created', () => {
  test('adopts its tools, its instructions and its lifecycle', async () => {
    const own = await startHttpFixture(TOKEN)
    const client = await clientOf(own)
    const plugin = await mcpPlugin({ clients: { adopted: client }, callTimeoutMs: 3_000 })

    expect(toolNamed(plugin, 'mcp__adopted__add').effect).toBe(EToolEffect.Read)
    expect(promptsTextOf(plugin)).toContain('HTTP_INSTRUCTIONS')

    const outcome = await invoke({
      tool: toolNamed(plugin, 'mcp__adopted__add'),
      input: { a: 2, b: 3 },
    })
    expect(outcome.ok).toBe(true)
    if (outcome.ok) expect(outcome.modelText).toBe('sum:5')

    await plugin.close()

    expect(own.hits.some((hit) => hit.startsWith('DELETE'))).toBe(true)
    expect(own.terminated()).toBe(true)
    await own.close()
  })
})

describe('mcpPlugin with a tools() result', () => {
  test('adds the tools under the name you give them', async () => {
    const client = await clientOf(fixture)
    try {
      const plugin = await mcpPlugin({ tools: { shared: await client.tools() } })

      expect(toolNamed(plugin, 'mcp__shared__add').effect).toBe(EToolEffect.Read)
      expect(promptsTextOf(plugin)).toBe('')

      const outcome = await invoke({
        tool: toolNamed(plugin, 'mcp__shared__add'),
        input: { a: 4, b: 5 },
      })
      expect(outcome.ok).toBe(true)
      if (outcome.ok) expect(outcome.modelText).toBe('sum:9')

      await plugin.close()
      expect(
        (await invoke({ tool: toolNamed(plugin, 'mcp__shared__add'), input: { a: 1, b: 1 } })).ok,
      ).toBe(false)
    } finally {
      await client.close()
    }
  })
})

describe('mcpPlugin source names', () => {
  test('rejects a timeout that is not a positive number', async () => {
    await expect(mcpPlugin({ callTimeoutMs: 0 })).rejects.toThrow(
      'the MCP callTimeoutMs must be a positive whole number of milliseconds',
    )
  })
  test('rejects a name shared by a server and a tool set before it connects', async () => {
    await expect(
      mcpPlugin({
        servers: [{ name: 'twice', transport: { kind: 'http', url: 'http://127.0.0.1:1/mcp' } }],
        tools: { twice: {} },
      }),
    ).rejects.toThrow("two MCP sources are named 'twice'")
  })

  test('rejects a client name that would break tool discovery', async () => {
    const own = await startHttpFixture(TOKEN)
    const client = await clientOf(own)
    await expect(mcpPlugin({ clients: { a__b: client } })).rejects.toThrow(
      "the MCP client name 'a__b' cannot contain '__'",
    )
    await client.close()
    await own.close()
  })
})
