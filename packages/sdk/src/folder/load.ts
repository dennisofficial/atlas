import { join, resolve } from 'node:path'

import type { ProviderOptions, ToolDefinition } from '@dltech/atlas-core'
import type { ToolSet } from 'ai'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { toolDefinitionsOf } from '../ai-tools'
import { createAgent } from '../create-agent'
import type { McpServer } from '../mcp'
import { skillsPlugin } from '../skills'
import type { Agent, CreateAgentOptions, ModelSource } from '../types'
import { readAgentConfig } from './agent-config'
import { readConnections } from './connections'
import { isDirectory } from './files'
import { readInstructions } from './instructions'
import { readTools } from './tools'

export type AgentFolder = {
  /** The model from `agent.ts`, when the folder has one. */
  model?: ModelSource | undefined
  /** `instructions.md` and the `instructions/` directory, joined with a blank line. */
  systemPrompt?: string | undefined
  /** `providerOptions` from `agent.ts`. */
  providerOptions?: ProviderOptions | undefined
  /** One `ToolDefinition` per module in `tools/`, in file name order. */
  tools: readonly ToolDefinition[]
  /** The skills plugin when `skills/` exists. */
  plugins: readonly Plugin[]
  /** `connections/` servers, ready for `mcpPlugin({ servers })`. The loader never connects. */
  mcpServers: readonly McpServer[]
}

export const loadAgentFolder = async (directory: string): Promise<AgentFolder> => {
  const root = resolve(directory)
  if (!(await isDirectory(root))) throw new Error(`the agent folder ${root} does not exist`)

  const [config, systemPrompt, tools, mcpServers, hasSkills] = await Promise.all([
    readAgentConfig(root),
    readInstructions(root),
    readTools(root),
    readConnections(root),
    isDirectory(join(root, 'skills')),
  ])

  return {
    ...(config === undefined ? {} : config),
    ...(systemPrompt === undefined ? {} : { systemPrompt }),
    tools,
    plugins: hasSkills ? [skillsPlugin({ directories: [join(root, 'skills')] })] : [],
    mcpServers,
  }
}

export type AgentFolderOverrides<T = unknown> = Omit<CreateAgentOptions<T>, 'model' | 'tools'> & {
  model?: ModelSource | undefined
  tools?: ToolSet | readonly ToolDefinition[] | undefined
}

export const createAgentFromFolder = async <T = unknown>(
  directory: string,
  overrides: AgentFolderOverrides<T> = {},
): Promise<Agent<T>> => {
  const folder = await loadAgentFolder(directory)
  const model = overrides.model ?? folder.model
  if (model === undefined)
    throw new Error(`${resolve(directory)} has no agent.ts model, and no model override was given`)

  const systemPrompt = overrides.systemPrompt ?? folder.systemPrompt
  const providerOptions = overrides.providerOptions ?? folder.providerOptions
  const tools = [...folder.tools, ...toolDefinitionsOf(overrides.tools)]

  return createAgent<T>({
    ...overrides,
    model,
    ...(systemPrompt === undefined ? {} : { systemPrompt }),
    ...(providerOptions === undefined ? {} : { providerOptions }),
    ...(tools.length === 0 ? {} : { tools }),
    plugins: [...folder.plugins, ...(overrides.plugins ?? [])],
  })
}
