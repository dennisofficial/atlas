import { EDefinitionOrigin, EToolEffect } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import type { McpCloudRow } from '../../core'
import { EMcpRejection, EMcpViewStatus } from '../../core'
import { mcpPod } from '..'
import { McpBridgeTool } from '../bridge-tool'
import { mcpConfigResource } from '../resources'
import { rowsOf } from '../roster'
import { EMcpServerStatus } from '../snapshot'
import { fakeDaemon, loadConfig, loadTools, recordingRig, snapshotEventOf } from './support'
import { MCP_TOOLS } from '../resources'

const docsTransport = { kind: 'stdio' as const, command: 'bun', args: ['run', 'server'] }

const searchTool = {
  name: 'search',
  description: 'Find documentation',
  inputSchema: { type: 'object' },
  annotations: { readOnlyHint: true },
}

const rowsOfCloud = (): readonly McpCloudRow[] => [
  { source: 'user', spec: { name: 'docs', transport: docsTransport } },
]

describe('config through the pod', () => {
  it('never reads a .mcp.json from the project', async () => {
    const daemon = fakeDaemon()
    daemon.files.set('/repo/.mcp.json', JSON.stringify({ docs: { command: 'repo-server' } }))
    const { snapshot } = await loadConfig({ daemon, rows: rowsOfCloud() })
    await loadTools({ daemon, rows: rowsOfCloud() })

    expect(snapshot.servers.map((server) => server.name)).toEqual(['docs'])
    expect(daemon.spawns.map((spawn) => spawn.command)).toEqual(['bun'])
  })

  it('serves no server from a project that has only a .mcp.json', async () => {
    const daemon = fakeDaemon()
    daemon.files.set('/repo/.mcp.json', JSON.stringify({ docs: { command: 'compat-server' } }))
    const { snapshot } = await loadConfig({ daemon, rows: [] })
    await loadTools({ daemon, rows: [] })

    expect(snapshot.servers).toEqual([])
    expect(daemon.spawns).toEqual([])
  })

  it('turns a cloud row that fails to parse into a rejection carrying the parse detail', async () => {
    const daemon = fakeDaemon()
    const { snapshot } = await loadConfig({
      daemon,
      rows: [{ source: 'user', spec: { name: 'docs' } }],
    })

    expect(snapshot.servers).toEqual([])
    expect(snapshot.rejections[0]?.detail).toContain('transport')
  })

  it('carries a cloud rejection beside the servers that did load', async () => {
    const daemon = fakeDaemon()
    const resource = mcpConfigResource({
      config: {
        read: async () => ({
          rows: rowsOfCloud(),
          rejections: [
            {
              rejection: EMcpRejection.Unreadable,
              name: 'sealed',
              definedIn: 'the cloud',
              origin: EDefinitionOrigin.User,
              detail: 'malformed encrypted secret blob',
            },
          ],
        }),
      },
    })
    const { ctx } = recordingRig(daemon)
    const snapshot = await resource.load({ ctx, directory: '/repo' })

    expect(snapshot.servers.map((server) => server.name)).toEqual(['docs'])
    expect(snapshot.rejections.map((rejection) => rejection.name)).toEqual(['sealed'])
  })
})

describe('bridge tools from a recorded snapshot', () => {
  it('offers only the sign-in tool before any tools snapshot', () => {
    const { ctx } = recordingRig(fakeDaemon())
    const pod = mcpPod({ config: { read: async () => ({ rows: [], rejections: [] }) } })

    expect((pod.tools?.(ctx) ?? []).map((tool) => tool.name)).toEqual(['operator_mcp_sign_in'])
  })

  it('bridges only connected servers, including those marked for retry', () => {
    const servers = Object.values(EMcpServerStatus).map((status) => ({
      name: status,
      origin: EDefinitionOrigin.User,
      transportKind: 'stdio' as const,
      configHash: 'c',
      status,
      tools: [searchTool],
      ...(status === EMcpServerStatus.Connected ? { retry: true } : {}),
    }))
    const { ctx } = recordingRig(fakeDaemon(), {
      records: [
        snapshotEventOf({
          resource: MCP_TOOLS,
          value: { configHash: 'h', directory: '/repo', servers },
        }),
      ],
    })
    const pod = mcpPod({ config: { read: async () => ({ rows: [], rejections: [] }) } })

    expect((pod.tools?.(ctx) ?? []).map((tool) => tool.name)).toEqual([
      'mcp__connected__search',
      'operator_mcp_sign_in',
    ])
  })

  const boot = async (
    tools: readonly {
      name: string
      annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }
    }[],
  ) => {
    const daemon = fakeDaemon({ 's1.docs': { tools } })
    const record = {
      configHash: 'h',
      directory: '/repo',
      servers: [
        {
          name: 'docs',
          origin: EDefinitionOrigin.User,
          transportKind: 'stdio' as const,
          configHash: 'c1',
          status: EMcpServerStatus.Connected,
          tools: tools.length > 0 ? [searchTool] : [],
        },
      ],
    }
    const { ctx } = recordingRig(daemon, {
      records: [snapshotEventOf({ resource: MCP_TOOLS, value: record })],
    })
    const pod = mcpPod({ config: { read: async () => ({ rows: [], rejections: [] }) } })
    return { tools: pod.tools?.(ctx) ?? [], daemon }
  }

  it('names tools mcp__<server>__<tool> and carries the server schema', async () => {
    const { tools } = await boot([searchTool])
    const tool = tools.find((candidate) => candidate.name === 'mcp__docs__search')

    expect(tool?.description).toBe('Find documentation')
    expect((tool as McpBridgeTool).jsonSchema).toEqual({ type: 'object' })
    expect(tool?.effect).toBe(EToolEffect.Read)
    expect(tool?.isConcurrencySafe?.({})).toBe(true)
  })

  it('maps the effect from the annotations', () => {
    expect(
      new McpBridgeTool({
        server: 'docs',
        info: { name: 'drop', annotations: { destructiveHint: true } },
        caller: () => undefined,
      }).effect,
    ).toBe(EToolEffect.Destructive)
    expect(
      new McpBridgeTool({ server: 'docs', info: { name: 'write' }, caller: () => undefined })
        .effect,
    ).toBe(EToolEffect.Write)
  })

  it('answers a call to a server that is not connected', async () => {
    const tool = new McpBridgeTool({
      server: 'gone',
      info: { name: 'search' },
      caller: () => undefined,
    })
    expect(
      await tool.invoke({
        input: {},
        signal: new AbortController().signal,
        idempotencyKey: 'k',
        projectDirectory: '/repo',
        threadId: 't1' as never,
      }),
    ).toEqual({ ok: false, reason: "the 'gone' MCP server is not connected" })
  })

  it('keeps a picture once, in the model parts, and not a second time in the output', async () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const tool = new McpBridgeTool({
      server: 'docs',
      info: { name: 'shot' },
      caller: () => ({
        name: 'docs',
        call: async () => ({
          kind: 'result',
          result: {
            content: [
              { type: 'text', text: 'the artboard' },
              { type: 'image', data: png, mimeType: 'image/png' },
            ],
          },
        }),
      }),
    })

    const outcome = await tool.invoke({
      input: {},
      signal: new AbortController().signal,
      idempotencyKey: 'k',
      projectDirectory: '/repo',
      threadId: 't1' as never,
    })
    if (!outcome.ok) throw new Error('the call was expected to succeed')

    expect(JSON.stringify(outcome.output)).not.toContain(png)
    expect(outcome.output).toEqual({
      server: 'docs',
      tool: 'shot',
      content: [
        { type: 'text', text: 'the artboard' },
        { type: 'image', mimeType: 'image/png', withheld: true },
      ],
    })
    expect(outcome.modelParts).toEqual([
      { type: 'text', text: 'the artboard' },
      { type: 'image', bytes: { kind: 'inline', data: png }, mediaType: 'image/png' },
    ])
  })
})

describe('rowsOf', () => {
  it('renders a failed server beside the rejections it kept', () => {
    const rows = rowsOf({
      configHash: 'h',
      directory: '/repo',
      servers: [
        {
          name: 'docs',
          origin: EDefinitionOrigin.User,
          transportKind: 'stdio',
          configHash: 'c',
          status: EMcpServerStatus.Failed,
          reason: 'boom',
          tools: [],
        },
      ],
    })
    expect(rows[0]).toMatchObject({ name: 'docs', status: EMcpViewStatus.Failed, reason: 'boom' })
  })
})
