import { join } from 'node:path'

import { ToolDefinition } from '@dltech/atlas-core'
import type { Tool } from 'ai'

import { aiSdkToolDefinition } from '../ai-tools'
import { importDefault, moduleFilesIn } from './files'

const TOOLS_DIRECTORY = 'tools'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isToolDefinition = (value: unknown): value is ToolDefinition =>
  value instanceof ToolDefinition

const isToolClass = (value: unknown): value is new () => ToolDefinition =>
  typeof value === 'function' && value.prototype instanceof ToolDefinition

const isAiSdkTool = (value: unknown): value is Tool =>
  isRecord(value) && typeof value['execute'] === 'function'

const definitionOf = (args: { name: string; value: unknown; path: string }): ToolDefinition => {
  if (isToolDefinition(args.value)) return args.value
  if (isToolClass(args.value)) return new args.value()
  if (isAiSdkTool(args.value)) return aiSdkToolDefinition({ name: args.name, tool: args.value })
  throw new Error(
    `${args.path} must default-export an AI SDK tool(), a ToolDefinition or a ToolDefinition class`,
  )
}

export const readTools = async (directory: string): Promise<readonly ToolDefinition[]> => {
  const files = await moduleFilesIn(join(directory, TOOLS_DIRECTORY))
  const seen = new Map<string, string>()
  const definitions: ToolDefinition[] = []
  for (const file of files) {
    const definition = definitionOf({
      name: file.name,
      value: await importDefault(file.path),
      path: file.path,
    })
    const previous = seen.get(definition.name)
    if (previous !== undefined) {
      throw new Error(
        `${file.path} defines the tool name "${definition.name}", which ${previous} already defines`,
      )
    }
    seen.set(definition.name, file.path)
    definitions.push(definition)
  }
  return definitions
}
