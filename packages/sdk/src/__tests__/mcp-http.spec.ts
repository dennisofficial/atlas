import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import { EToolEffect, type PromptContext } from '@dltech/atlas-core'

import { mcpPlugin, type McpPlugin } from '../mcp'
import { startHttpFixture, type HttpFixture } from './mcp-http-server'
import { invoke, toolNamed } from './mcp-invocation'

const TOKEN = 'http-token'

let fixture: HttpFixture
let plugin: McpPlugin

const headers = { authorization: `Bearer ${TOKEN}` }

beforeAll(async () => {
  fixture = await startHttpFixture(TOKEN)
  plugin = await mcpPlugin({
    servers: [
      {
        name: 'remote',
        transport: { kind: 'http', url: `${fixture.url}?token=url-secret`, headers },
      },
    ],
    connectTimeoutMs: 15_000,
    callTimeoutMs: 3_000,
  })
})

afterAll(async () => {
  await plugin.close()
  await fixture.close()
})

describe('mcpPlugin over streamable http', () => {
  test('sends the declared headers and calls a tool', async () => {
    const outcome = await invoke({
      tool: toolNamed(plugin, 'mcp__remote__add'),
      input: { a: 1, b: 2 },
    })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelText).toBe('sum:3')
    expect(fixture.hits.some((hit) => hit.startsWith('POST'))).toBe(true)
  })

  test('keeps a read-only tool read and carries the instructions', () => {
    expect(toolNamed(plugin, 'mcp__remote__add').effect).toBe(EToolEffect.Read)
    const text = plugin.pod.prompts
      .map((fragment) => fragment.text(undefined as unknown as PromptContext))
      .join('\n')
    expect(text).toContain('HTTP_INSTRUCTIONS')
  })

  test('fails startup when the server refuses the credentials', async () => {
    const attempt = mcpPlugin({
      servers: [
        {
          name: 'locked',
          transport: {
            kind: 'http',
            url: `${fixture.url}?token=url-secret`,
            headers: { authorization: 'Bearer wrong-token' },
          },
        },
      ],
      connectTimeoutMs: 5_000,
    })

    await expect(attempt).rejects.toThrow("the 'locked' MCP server could not be started")
    await expect(attempt).rejects.not.toThrow(TOKEN)
    await expect(attempt).rejects.not.toThrow('url-secret')
    await expect(attempt).rejects.not.toThrow('wrong-token')
  })

  test('terminates the http session on close', async () => {
    const own = await startHttpFixture(TOKEN)
    const attached = await mcpPlugin({
      servers: [{ name: 'remote', transport: { kind: 'http', url: own.url, headers } }],
      connectTimeoutMs: 15_000,
    })

    await attached.close()

    expect(own.hits.some((hit) => hit.startsWith('DELETE'))).toBe(true)
    expect(own.terminated()).toBe(true)
    await own.close()
  })
})
