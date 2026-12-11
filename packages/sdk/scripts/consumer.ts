import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  type CreateAgentOptions,
  type Agent,
  type ToolRun,
  type ToolOutcome,
} from '@byatlas/agent-sdk'
import { bashTool, fileTools } from '@byatlas/agent-sdk/tools'
import { z } from 'zod'

const inputSchema = z.object({ query: z.string() }).strict()

export class EchoTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'echo'
  readonly description = 'echo the query back'
  readonly effect = EToolEffect.Read
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    return { ok: true, output: args.input.query, modelText: args.input.query }
  }
}

export const start = (options: CreateAgentOptions): Agent => createAgent(options)

const compatible = createOpenAICompatible({
  name: 'custom',
  baseURL: 'https://example.com/v1',
  apiKey: 'sk-test',
})

export const customModel = (): Agent => createAgent({ model: compatible.chatModel('my-model') })

export const buildAgent = (): Agent =>
  createAgent({ model: compatible.chatModel('other-model'), tools: [new EchoTool()] })

export const withPrebuiltTools = (): Agent =>
  createAgent({
    model: compatible.chatModel('tool-model'),
    tools: { ...fileTools({ root: process.cwd() }), ...bashTool({ cwd: process.cwd() }) },
  })
