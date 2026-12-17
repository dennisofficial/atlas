import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import {
  toThreadId,
  type ToolDeclaration,
  type ToolDefinition,
  type ToolOutcome,
} from '@dltech/atlas-core'

import type { McpPlugin } from '../mcp'

export const toolsOf = (plugin: McpPlugin): readonly ToolDefinition[] =>
  plugin.pod.tools?.(undefined as unknown as PluginPodContext) ?? []

export const toolNamed = (plugin: McpPlugin, name: string): ToolDefinition => {
  const tool = toolsOf(plugin).find((candidate) => candidate.name === name)
  if (tool === undefined) throw new Error(`no tool is named '${name}'`)
  return tool
}

export const declarationOf = (tool: ToolDefinition): ToolDeclaration => tool

export const invoke = (args: {
  tool: ToolDefinition
  input?: unknown
  signal?: AbortSignal
}): Promise<ToolOutcome> =>
  args.tool.invoke({
    input: args.input,
    signal: args.signal ?? new AbortController().signal,
    idempotencyKey: 'test-call',
    projectDirectory: process.cwd(),
    threadId: toThreadId('main'),
  })
