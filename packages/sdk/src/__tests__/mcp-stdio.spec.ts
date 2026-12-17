import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'

import { EToolEffect, type PromptContext } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { mcpPlugin, type McpPlugin } from '../mcp'
import { declarationOf, invoke, toolNamed, toolsOf } from './mcp-invocation'

const fixture = join(import.meta.dir, 'mcp-stdio-server.ts')

const servers = [
  {
    name: 'local',
    transport: {
      kind: 'stdio' as const,
      command: process.execPath,
      args: [fixture],
      env: { FIXTURE_TOKEN: 'fixture-token' },
    },
  },
]

const promptsTextOf = (plugin: McpPlugin): string =>
  plugin.pod.prompts
    .map((fragment) => fragment.text(undefined as unknown as PromptContext))
    .join('\n')

let plugin: McpPlugin

beforeAll(async () => {
  process.env['AMBIENT_SECRET'] = 'ambient-secret'
  plugin = await mcpPlugin({ servers, connectTimeoutMs: 15_000, callTimeoutMs: 3_000 })
})

afterAll(async () => {
  await plugin.close()
  delete process.env['AMBIENT_SECRET']
})

describe('mcpPlugin over stdio', () => {
  test('exposes each tool under the mcp prefix and defers it', () => {
    const tools = toolsOf(plugin)
    const names = tools.map((tool) => tool.name)

    expect(names).toContain('mcp__local__echo')
    expect(names).toContain('mcp__local__broken')
    expect(tools.every((tool) => declarationOf(tool).deferred === true)).toBe(true)
  })

  test('derives the effect from the annotations', () => {
    expect(toolNamed(plugin, 'mcp__local__echo').effect).toBe(EToolEffect.Read)
    expect(toolNamed(plugin, 'mcp__local__broken').effect).toBe(EToolEffect.Write)
    expect(toolNamed(plugin, 'mcp__local__wipe').effect).toBe(EToolEffect.Destructive)
  })

  test('carries the server instructions as a prompt fragment', () => {
    expect(promptsTextOf(plugin)).toContain('STDIO_INSTRUCTIONS')
  })

  test('returns text content as model text', async () => {
    const outcome = await invoke({
      tool: toolNamed(plugin, 'mcp__local__echo'),
      input: { text: 'hello' },
    })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelText).toBe('echo:hello')
    expect(outcome.output).toEqual({
      server: 'local',
      tool: 'echo',
      content: [{ type: 'text', text: 'echo:hello' }],
    })
  })

  test('prefers structured content and keeps the raw values in the output', async () => {
    const outcome = await invoke({
      tool: toolNamed(plugin, 'mcp__local__structured'),
      input: { name: 'Ada' },
    })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelText).toBe('{"greeting":"hi Ada"}')
    expect(outcome.output).toEqual({
      server: 'local',
      tool: 'structured',
      structuredContent: { greeting: 'hi Ada' },
    })
  })

  test('passes an image through as a model part without inline data in the output', async () => {
    const outcome = await invoke({ tool: toolNamed(plugin, 'mcp__local__picture') })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelParts?.some((part) => part.type === 'image')).toBe(true)
    expect(outcome.modelText).toBe('one picture')
    expect(JSON.stringify(outcome.output)).not.toContain('aGk=')
    expect(JSON.stringify(outcome.output)).toContain('"withheld":true')
  })

  test('reports a tool error as a failed outcome', async () => {
    const outcome = await invoke({ tool: toolNamed(plugin, 'mcp__local__broken') })

    expect(outcome).toEqual({ ok: false, reason: 'tools broke' })
  })

  test('caps a result over the model text limit', async () => {
    const outcome = await invoke({ tool: toolNamed(plugin, 'mcp__local__huge') })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelText).toContain('Only the first 30000 of 31010 characters are shown.')
    expect(outcome.modelText.length).toBeLessThan(31_000)
  })

  test('passes only the declared environment, not the ambient one', async () => {
    const outcome = await invoke({ tool: toolNamed(plugin, 'mcp__local__environment') })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelText).toBe('FIXTURE_TOKEN=fixture-token;AMBIENT_SECRET=missing')
  })

  test('refuses a call whose signal is already aborted', async () => {
    const outcome = await invoke({
      tool: toolNamed(plugin, 'mcp__local__echo'),
      input: { text: 'hello' },
      signal: AbortSignal.abort(),
    })

    expect(outcome).toEqual({ ok: false, reason: 'the call was aborted before it started' })
  })

  test('aborts an in-flight call', async () => {
    const controller = new AbortController()
    const running = invoke({
      tool: toolNamed(plugin, 'mcp__local__slow'),
      signal: controller.signal,
    })
    controller.abort()

    expect(await running).toEqual({ ok: false, reason: 'the call was aborted' })
  })

  test('reaches the tools through tool_search in an agent turn', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'tool_search', input: { query: 'echo' } }] },
      { calls: [{ callId: 'c2', name: 'mcp__local__echo', input: { text: 'via agent' } }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [plugin] })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(model.requests[0]?.tools?.some((tool) => tool.name === 'mcp__local__echo')).toBe(false)
    expect(model.requests[1]?.tools?.some((tool) => tool.name === 'mcp__local__echo')).toBe(true)
  })
})

describe('mcpPlugin tool pagination', () => {
  test('lists every page the server returns', async () => {
    const paged = await mcpPlugin({
      servers: [
        {
          name: 'paged',
          transport: {
            kind: 'stdio',
            command: process.execPath,
            args: [join(import.meta.dir, 'mcp-paged-server.ts')],
          },
        },
      ],
      connectTimeoutMs: 15_000,
    })
    try {
      expect(toolsOf(paged).map((tool) => tool.name)).toEqual([
        'mcp__paged__one',
        'mcp__paged__two',
        'mcp__paged__three',
      ])
    } finally {
      await paged.close()
    }
  })
})

describe('mcpPlugin call timeout', () => {
  test('fails a slow call and keeps the connection usable', async () => {
    const timed = await mcpPlugin({ servers, connectTimeoutMs: 15_000, callTimeoutMs: 50 })
    try {
      const slow = await invoke({ tool: toolNamed(timed, 'mcp__local__slow') })
      expect(slow.ok).toBe(false)

      const echo = await invoke({
        tool: toolNamed(timed, 'mcp__local__echo'),
        input: { text: 'again' },
      })
      expect(echo.ok).toBe(true)
    } finally {
      await timed.close()
    }
  })
})

describe('mcpPlugin close', () => {
  test('makes tools fail after close and tolerates a second close', async () => {
    const closed = await mcpPlugin({ servers, connectTimeoutMs: 15_000 })
    const echo = toolNamed(closed, 'mcp__local__echo')

    await closed.close()
    await closed.close()

    expect(await invoke({ tool: echo, input: { text: 'hello' } })).toEqual({
      ok: false,
      reason: "the 'local' MCP server is not connected",
    })
  })
})

describe('mcpPlugin startup failures', () => {
  test('rejects a server that never starts', async () => {
    const attempt = mcpPlugin({
      servers: [
        {
          name: 'missing',
          transport: { kind: 'stdio', command: 'atlas-no-such-command-xyz' },
        },
      ],
      connectTimeoutMs: 5_000,
    })

    await expect(attempt).rejects.toThrow("the 'missing' MCP server could not be started")
  })

  test('rejects duplicate server names before connecting', async () => {
    const server = {
      name: 'twice',
      transport: { kind: 'http' as const, url: 'http://127.0.0.1:1/mcp' },
    }

    await expect(mcpPlugin({ servers: [server, server] })).rejects.toThrow(
      "two MCP servers are named 'twice'",
    )
  })

  test('rejects a server name that would break tool discovery', async () => {
    await expect(
      mcpPlugin({
        servers: [{ name: 'a__b', transport: { kind: 'http', url: 'http://127.0.0.1:1/mcp' } }],
      }),
    ).rejects.toThrow("the MCP server name 'a__b' cannot contain '__'")
  })

  test('rejects a malformed url', async () => {
    await expect(
      mcpPlugin({ servers: [{ name: 'bad', transport: { kind: 'http', url: 'not a url' } }] }),
    ).rejects.toThrow("the 'bad' MCP server needs a valid URL")
  })
})
