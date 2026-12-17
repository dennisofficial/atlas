import { isRecord } from '@dltech/atlas-core'
import { McpBridgeTool, type McpCallResult } from '@dltech/atlas-plugin-mcp/pod'

import { messageOf, redactOf, type Connection } from './connection'
import type { McpSdk } from './sdk'

export type McpCaller = {
  name: string
  call(call: {
    tool: string
    input: unknown
    signal?: AbortSignal | undefined
  }): Promise<McpCallResult>
}

type CallToolOutcome = Awaited<ReturnType<InstanceType<McpSdk['Client']>['callTool']>>

const abortedOf = (text: string): McpCallResult => ({
  content: [{ type: 'text', text }],
  isError: true,
})

const argumentsOf = (args: {
  input: unknown
  server: string
  tool: string
}): Record<string, unknown> | undefined => {
  const input = args.input
  if (input === undefined || input === null) return undefined
  if (!isRecord(input))
    throw new Error(`the '${args.server}' tool '${args.tool}' needs an object of arguments`)
  return input
}

const callResultOf = (raw: CallToolOutcome): McpCallResult => {
  if ('toolResult' in raw)
    throw new Error('the tool started a task, which this SDK does not follow')
  return raw
}

export const callerOf = (args: {
  connection: Connection
  callTimeoutMs: number
}): McpCaller | undefined => {
  const { connection } = args
  if (connection.closed) return undefined
  const aborted = (signal: AbortSignal | undefined): boolean => signal?.aborted === true
  return {
    name: connection.server.name,
    call: async (call) => {
      if (aborted(call.signal)) return abortedOf('the call was aborted before it started')
      try {
        const input = argumentsOf({
          input: call.input,
          server: connection.server.name,
          tool: call.tool,
        })
        const options = {
          ...(call.signal === undefined ? {} : { signal: call.signal }),
          timeout: args.callTimeoutMs,
          maxTotalTimeout: args.callTimeoutMs,
        }
        const raw = await connection.client.callTool(
          input === undefined ? { name: call.tool } : { name: call.tool, arguments: input },
          undefined,
          options,
        )
        return callResultOf(raw)
      } catch (error) {
        if (aborted(call.signal)) return abortedOf('the call was aborted')
        const text = redactOf({ text: messageOf(error), url: connection.url })
        throw new Error(text, { cause: error })
      }
    },
  }
}

export const toolsOf = (args: {
  connections: readonly Connection[]
  callTimeoutMs: number
}): readonly McpBridgeTool[] => {
  const names = new Set<string>()
  const tools: McpBridgeTool[] = []
  for (const connection of args.connections) {
    for (const info of connection.tools) {
      const tool = new McpBridgeTool({
        server: connection.server.name,
        info,
        caller: () => callerOf({ connection, callTimeoutMs: args.callTimeoutMs }),
      })
      if (names.has(tool.name)) throw new Error(`two MCP tools are named '${tool.name}'`)
      names.add(tool.name)
      tools.push(tool)
    }
  }
  return tools
}
