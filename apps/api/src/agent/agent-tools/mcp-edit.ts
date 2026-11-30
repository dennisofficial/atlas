import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { mcpTransportSchema, type McpTransport } from '@dltech/atlas-plugin-mcp/core'
import { EMcpServerScope } from '@dltech/atlas-wire/web'
import { z } from 'zod'

import type { McpConfigClient, McpServerView } from '../config/cloud-config-store'
import { done, fail, foreignProject, listing, reasonOf } from './cloud-outcome'

export enum EMcpEditAction {
  List = 'list',
  Add = 'add',
  Remove = 'remove',
  Enable = 'enable',
  Disable = 'disable',
}

export const mcpEditInputSchema = z.strictObject({
  action: z.enum(EMcpEditAction),
  name: z.string().min(1).optional(),
  transport: mcpTransportSchema.optional(),
  proxy: z.boolean().optional(),
  scope: z.enum(EMcpServerScope).default(EMcpServerScope.Project),
})

type Input = z.output<typeof mcpEditInputSchema>

const description = [
  'List and change the MCP servers this project’s sessions load from Atlas.',
  'action is list, add, remove, disable or enable.',
  'scope is project or group. project servers load for this project alone; group servers load for every project of this project’s group.',
  'name is the server name.',
  'transport is stdio {command, args, env} or http {url, headers}.',
  'add writes a server with a transport.',
  'disable keeps the transport of a server and stops it loading.',
  'enable re-enables a server that still carries a transport.',
  'proxy runs the server on your Mac instead of in the sandbox.',
  'Changes apply at the start of the next turn.',
].join(' ')

const keysNote = (args: { label: string; record: Record<string, string> | undefined }): string => {
  const keys = Object.keys(args.record ?? {})
  return keys.length === 0 ? '' : ` ${args.label}: ${keys.join(', ')}`
}

const transportLine = (transport: McpTransport): string => {
  if (transport.kind === 'http') {
    return `http ${transport.url}${keysNote({ label: 'headers', record: transport.headers })}`
  }
  return `stdio ${transport.command}${keysNote({ label: 'env', record: transport.env })}`
}

const rowLine = (row: McpServerView): string => {
  const base =
    row.transport === undefined
      ? `${row.name} (no transport)`
      : `${row.name} ${transportLine(row.transport)}`
  const proxied = row.proxy ? `${base} (on your Mac)` : base
  return row.disabled ? `${proxied} (disabled)` : proxied
}

const need = (args: { value: string | undefined; field: string }): string | ToolOutcome =>
  args.value === undefined ? fail(`${args.field} is required for this action`) : args.value

const isFailure = (value: string | ToolOutcome): value is ToolOutcome => typeof value !== 'string'

const APPLIES = 'It applies at the start of the next turn.'

const change = async (args: {
  client: McpConfigClient
  input: Input
  name: string
}): Promise<ToolOutcome> => {
  const { client, input, name } = args
  if (input.action === EMcpEditAction.Remove) {
    const removed = await client.removeMcpServer(name, input.scope)
    return removed
      ? done({ text: `Removed mcp server ${name}. ${APPLIES}` })
      : fail(`there is no mcp server "${name}"`)
  }
  if (input.action === EMcpEditAction.Add) {
    if (input.transport === undefined) return fail('transport is required to add a server')
    await client.putMcpServer(
      {
        name,
        transport: input.transport,
        disabled: false,
        proxy: input.proxy === true,
      },
      input.scope,
    )
    return done({ text: `Set mcp server ${name}. ${APPLIES}` })
  }
  const existing = await client.readMcpServer(name, input.scope)
  if (existing === null) return fail(`there is no mcp server "${name}"`)
  if (input.action === EMcpEditAction.Disable) {
    await client.putMcpServer(
      {
        name,
        transport: existing.transport,
        disabled: true,
        proxy: existing.proxy,
      },
      input.scope,
    )
    return done({ text: `Disabled mcp server ${name}. ${APPLIES}` })
  }
  if (existing.transport === undefined) {
    return fail(`mcp server "${name}" has no transport. Add a transport to enable it.`)
  }
  await client.putMcpServer(
    {
      name,
      transport: existing.transport,
      disabled: false,
      proxy: existing.proxy,
    },
    input.scope,
  )
  return done({ text: `Enabled mcp server ${name}. ${APPLIES}` })
}

export class McpEditTool extends SchemaTool<typeof mcpEditInputSchema> {
  readonly name = 'mcp-edit'
  readonly description = description
  readonly effect = EToolEffect.Write
  readonly inputSchema = mcpEditInputSchema
  readonly deferred = true
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly access: { client: McpConfigClient; projectId: string }) {
    super()
  }

  protected override async run({
    input,
  }: ToolRun<typeof mcpEditInputSchema>): Promise<ToolOutcome> {
    const { client, projectId } = this.access
    const foreign = foreignProject({ own: projectId, bound: client.projectId })
    if (foreign !== undefined) return foreign
    try {
      if (input.action === EMcpEditAction.List) {
        return listing({
          title: 'mcp servers',
          lines: (await client.listMcpServers(input.scope)).map(rowLine),
        })
      }
      const name = need({ value: input.name, field: 'name' })
      if (isFailure(name)) return name
      return await change({ client, input, name })
    } catch (error) {
      return fail(reasonOf(error))
    }
  }
}
