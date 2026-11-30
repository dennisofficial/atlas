import {
  EToolEffect,
  SchemaTool,
  TOUCHES_PATHS_IT_CANNOT_NAME,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { readResource, type PluginPodContext, type PodResource } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import type { McpSignInBook } from './sign-in-book'
import type { McpConfigSnapshot } from './snapshot'

const signInSchema = z.strictObject({ name: z.string().min(1) })

export class McpSignInTool extends SchemaTool<typeof signInSchema> {
  readonly name = 'operator_mcp_sign_in'
  readonly effect = EToolEffect.Write
  readonly inputSchema = signInSchema
  readonly deferred = true
  override readonly pathFields = TOUCHES_PATHS_IT_CANNOT_NAME
  readonly description = [
    'Sign in to an MCP server that the roster shows as needs-auth, or as failed because a sign-in was refused. The result is a link the operator opens and approves in their browser, which creates the grant this session uses.',
    'Call it when a tool answers that its MCP server needs a sign-in, or when the mcp view reports needs-auth or a refused sign-in. Nothing is pasted back into the session, and the token never enters the transcript or the sandbox.',
    'A stdio server starts a process with its own credentials and has no sign-in to start.',
  ].join(' ')

  constructor(
    private readonly args: {
      ctx: PluginPodContext
      resource: PodResource<McpConfigSnapshot>
      signIns: McpSignInBook
    },
  ) {
    super()
  }

  protected override async run({ input }: ToolRun<typeof signInSchema>): Promise<ToolOutcome> {
    const snapshot = readResource({ ctx: this.args.ctx, resource: this.args.resource })
    const server = snapshot?.servers.find((candidate) => candidate.name === input.name)
    if (server === undefined)
      return {
        ok: false,
        reason: `no MCP server is named ${input.name} in this session; the mcp view lists the ones it has`,
      }
    const transport = server.transport
    if (transport?.kind !== 'http')
      return {
        ok: false,
        reason: `the ${server.name} MCP server starts a process that carries its own credentials, so it has no sign-in to start`,
      }

    const begun = await this.args.ctx.control.mcp.begin({
      name: server.name,
      url: transport.url,
    })
    if (!begun.ok) return { ok: false, reason: begun.reason }

    await this.recordCard({ server: server.name, url: begun.url, expiresAt: begun.expiresAt })
    this.args.signIns.note({
      server: server.name,
      ...(begun.expiresAt === undefined ? {} : { expiresAt: begun.expiresAt }),
    })

    return {
      ok: true,
      output: { name: server.name, url: begun.url },
      modelText: `A sign-in card for the ${server.name} MCP server is now in the transcript. The operator opens it and approves at the provider. The server connects as soon as they approve, and its tools then show in tool_search. Nothing is pasted back here.`,
    }
  }

  private async recordCard(args: {
    server: string
    url: string
    expiresAt: string | undefined
  }): Promise<void> {
    try {
      await this.args.ctx.append([
        {
          type: 'mcp-sign-in-started',
          server: args.server,
          url: args.url,
          ...(args.expiresAt === undefined ? {} : { expiresAt: args.expiresAt }),
          sessionId: this.args.ctx.sessionId,
        },
      ])
    } catch (error) {
      this.args.ctx.log(
        `mcp: recording the sign-in card for ${args.server} failed: ${String(error)}`,
      )
    }
  }
}
