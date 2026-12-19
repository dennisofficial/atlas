import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  asAiSdkAgent,
  restoreChat,
  sqliteRuntime,
  createAgent,
  instructionsPlugin,
  skillsPlugin,
  mcpPlugin,
  subscriptionsPlugin,
  type McpServer,
  type SubscriptionAdapter,
  type WorkspaceFiles,
  type CreateAgentOptions,
  type Agent,
  type ToolRun,
  type ToolOutcome,
} from '@byatlas/agent-sdk'
import { bashTool, fileTools } from '@byatlas/agent-sdk/tools'
import {
  createSandbox,
  defineSandboxProvider,
  local,
  sandboxTools,
  unprivileged,
  type SandboxProvider,
} from '@byatlas/agent-sdk/sandbox'
import { vercelSandbox } from '@byatlas/agent-sdk/sandbox/vercel'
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

export const sandboxProvider = (): SandboxProvider =>
  process.env.VERCEL === '1' ? vercelSandbox({ persistent: true }) : local()

export const sandboxedTools = () =>
  sandboxTools({ sandbox: unprivileged({ uid: 1000, gid: 1000 }) })

export const customSandbox = () =>
  defineSandboxProvider({
    name: 'custom',
    environment: () => ({
      prepare: async () => ({}),
      start: async () => {
        throw new Error('only a type check')
      },
      resume: async () => {
        throw new Error('only a type check')
      },
      onSessionEnd: async () => undefined,
    }),
  })

export const sandboxSession = () => createSandbox({ provider: customSandbox(), sessionId: 'main' })

export const start = (options: CreateAgentOptions): Agent => createAgent(options)

const compatible = createOpenAICompatible({
  name: 'custom',
  baseURL: 'https://example.com/v1',
  apiKey: 'sk-test',
})

export const configure = async (
  files: WorkspaceFiles,
  servers: McpServer[],
  adapters: SubscriptionAdapter[],
) => {
  const mcp = await mcpPlugin({ servers })
  const subscriptions = subscriptionsPlugin({ adapters })
  return {
    plugins: [
      instructionsPlugin({ files, root: '.' }),
      skillsPlugin({ files }),
      subscriptions,
      mcp,
    ],
    close: () => Promise.all([mcp.close(), subscriptions.close()]),
  }
}

export const review = async (): Promise<string | undefined> => {
  const runtime = sqliteRuntime('review.db')
  try {
    const agent = createAgent({
      model: compatible.chatModel('review'),
      runtime,
      output: z.object({ verdict: z.string() }),
      maxSteps: 5,
      toolApproval: { edit: 'user-approval' },
    })
    const adapter = asAiSdkAgent(agent)
    const stream = await adapter.stream({ prompt: 'review' })
    const typed: string | undefined = (await stream.atlasResult).output?.verdict
    const generated = await adapter.generate({ prompt: 'review' })
    const raw: string = generated.output.trim()
    const snapshot = await restoreChat({ agent })
    const stored = await runtime.readOutput({
      threadId: 'main',
      output: z.object({ verdict: z.string() }),
    })
    return (
      stored?.verdict ??
      generated.atlasResult.output?.verdict ??
      typed ??
      snapshot.messages[0]?.id ??
      raw
    )
  } finally {
    await runtime.close()
  }
}

export const customModel = (): Agent => createAgent({ model: compatible.chatModel('my-model') })

export const buildAgent = (): Agent =>
  createAgent({ model: compatible.chatModel('other-model'), tools: [new EchoTool()] })

export const withPrebuiltTools = (): Agent =>
  createAgent({
    model: compatible.chatModel('tool-model'),
    tools: { ...fileTools({ root: process.cwd() }), ...bashTool({ cwd: process.cwd() }) },
  })
