import { PromptFragment, type PromptContext } from '@dltech/atlas-core'

import type { Connection } from './connection'

export class McpInstructions extends PromptFragment {
  readonly id: string
  private readonly server: string
  private readonly instructions: string

  constructor(args: { server: string; instructions: string }) {
    super()
    this.id = `mcp:${args.server}`
    this.server = args.server
    this.instructions = args.instructions
  }

  text(_ctx: PromptContext): string {
    return `The '${this.server}' MCP server sent these instructions:\n\n${this.instructions}`
  }
}

export const promptsOf = (connections: readonly Connection[]): readonly PromptFragment[] =>
  connections.flatMap((connection) =>
    connection.instructions === undefined || connection.instructions === ''
      ? []
      : [
          new McpInstructions({
            server: connection.server.name,
            instructions: connection.instructions,
          }),
        ],
  )
