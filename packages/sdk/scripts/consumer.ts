import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  artifactModel,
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
  isToolPart,
  parseUnifiedDiff,
  toolTitleOf,
  isTruncated,
  type ToolOutputOf,
  type ToolPartOf,
} from '@byatlas/agent-sdk/tool-parts'
import { toolViewOf, type ToolView } from '@byatlas/agent-sdk/tool-view'
import { ToolCall, useToolCalls } from '@byatlas/agent-sdk/tool-view/react'
import {
  createSandboxSession,
  local,
  sandboxTools,
  SandboxProvider,
  unprivileged,
} from '@byatlas/agent-sdk/sandbox'
import { vercelSandbox } from '@byatlas/agent-sdk/sandbox/vercel'
import { fromEveSandbox, type EveSandboxEnvironment } from '@byatlas/agent-sdk/sandbox/eve'
import {
  collectAgentEvents,
  defineEval,
  runEval,
  scriptedModel,
  type AgentEventCollector,
  type EvalResult,
} from '@byatlas/agent-sdk/testing'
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

export const bashTitleOf = (part: unknown): string | undefined =>
  isToolPart(part, 'bash', { state: 'output-available' }) ? toolTitleOf(part) : undefined

export const bashExitCodeOf = (part: ToolPartOf<'bash'>): number | undefined =>
  part.state === 'output-available' ? part.output.exitCode : undefined

export const addedLinesOf = (output: ToolOutputOf<'edit'>): number =>
  parseUnifiedDiff(output.diff)
    .flatMap((hunk) => hunk.lines)
    .filter((line) => line.kind === 'added').length

export const cutOutputOf = (output: unknown): boolean => isTruncated(output)

export const sandboxProvider = (): SandboxProvider =>
  process.env.VERCEL === '1' ? vercelSandbox({ persistent: true }) : local()

export const sandboxedTools = () =>
  sandboxTools({ sandbox: unprivileged({ uid: 1000, gid: 1000 }) })

export class CustomSandbox extends SandboxProvider {
  readonly name = 'custom'

  async start(): Promise<never> {
    throw new Error('only a type check')
  }

  async resume(): Promise<never> {
    throw new Error('only a type check')
  }

  async stop(): Promise<void> {}
}

export const sandboxSession = () =>
  createSandboxSession({ provider: new CustomSandbox(), sessionId: 'main' })

export const eveSandbox = (environment: EveSandboxEnvironment) => fromEveSandbox(environment, {})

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
export const artifactModelOf = (env: Record<string, string>) =>
  artifactModel({
    provider: 'anthropic',
    kind: 'oauth',
    token: env.CLAUDE_TOKEN ?? '',
    model: 'claude-sonnet-4-6',
    accountId: env.CODEX_TOKEN_ACCOUNT_ID,
    effort: 'medium',
  })
export const buildAgent = (): Agent =>
  createAgent({ model: compatible.chatModel('other-model'), tools: [new EchoTool()] })

export const withPrebuiltTools = (): Agent =>
  createAgent({
    model: compatible.chatModel('tool-model'),
    tools: { ...fileTools({ root: process.cwd() }), ...bashTool({ cwd: process.cwd() }) },
  })

export const weatherEval = () =>
  defineEval({
    name: 'smoke',
    model: scriptedModel(['sunny']),
    createAgent: { analytics: false },
    run: async (t) => {
      await t.send('weather?')
      t.textContains('sunny')
    },
  })

export const runSmokeEval = (): Promise<EvalResult> => runEval(weatherEval())

export const eventsOf = (agent: Agent): AgentEventCollector => collectAgentEvents(agent)

export const viewOfCall = (call: Parameters<typeof toolViewOf>[0]): ToolView => toolViewOf(call)

export const toolPartsOf = (): readonly string[] => Object.keys(ToolCall)

export const toolCallsHook: typeof useToolCalls = useToolCalls
