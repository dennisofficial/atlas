import {
  EToolEffect,
  SchemaTool,
  TOUCHES_PATHS_IT_CANNOT_NAME,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { z } from 'zod'

import { createAgent, type TurnResult } from '../index'
import type { SubAgentsPluginOptions } from './types'

export const SPAWN_TOOL_NAME = 'agent_spawn'

export const spawnSchema = z
  .object({
    brief: z
      .string()
      .min(1)
      .describe('The full task for the sub-agent. It has no access to this conversation.'),
  })
  .strict()

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const interruptedOutcome = (): ToolOutcome => ({
  ok: false,
  reason: 'the sub-agent was interrupted',
})

class AgentSpawnTool extends SchemaTool<typeof spawnSchema> {
  readonly name = SPAWN_TOOL_NAME
  readonly description =
    'Run a fresh child agent on one self-contained task and wait for its final message. ' +
    'The child starts with its own model, tools, system prompt and approval policy, and no ' +
    'memory of this conversation. Give it the whole brief; it cannot ask follow-up questions.'
  readonly effect = EToolEffect.Destructive
  readonly inputSchema = spawnSchema
  override readonly pathFields = TOUCHES_PATHS_IT_CANNOT_NAME
  private readonly options: SubAgentsPluginOptions

  constructor(options: SubAgentsPluginOptions) {
    super()
    this.options = options
  }

  protected override async run(args: ToolRun<typeof spawnSchema>): Promise<ToolOutcome> {
    if (args.signal.aborted) return interruptedOutcome()
    const child = createAgent({
      model: this.options.model,
      threadId: `sub-agent-${args.idempotencyKey}`,
      cwd: args.projectDirectory,
      tools: this.options.tools,
      systemPrompt: this.options.systemPrompt,
      toolApproval: this.options.toolApproval,
      maxSteps: this.options.maxSteps,
      timeoutMs: this.options.timeoutMs,
      analytics: false,
    })
    const handleAbort = (): void => child.interrupt()
    args.signal.addEventListener('abort', handleAbort, { once: true })
    try {
      const outcome = await child.send(args.input.brief)
      if (outcome.status !== ETurnStatus.Completed) {
        return { ok: false, reason: this.failureReason(outcome) }
      }
      const text = outcome.text ?? (await child.lastText())
      return {
        ok: true,
        output: text ?? null,
        modelText: text ?? 'the sub-agent completed without a reply',
      }
    } catch (error) {
      return { ok: false, reason: `the sub-agent failed: ${reasonOf(error)}` }
    } finally {
      args.signal.removeEventListener('abort', handleAbort)
    }
  }

  private failureReason(outcome: TurnResult): string {
    switch (outcome.status) {
      case ETurnStatus.Paused:
        return `the sub-agent paused for approval on "${outcome.callId}": pass the approval in the sub-agent tool policy`
      case ETurnStatus.Failed:
        return `the sub-agent failed: ${outcome.message}`
      default:
        return this.stoppedReason(outcome)
    }
  }

  private stoppedReason(outcome: TurnResult): string {
    if (outcome.stopReason !== undefined) {
      return `the sub-agent stopped: ${outcome.stopReason}`
    }
    return `the sub-agent stopped: ${outcome.status}`
  }
}

export const agentSpawnTool = (options: SubAgentsPluginOptions): SchemaTool<typeof spawnSchema> =>
  new AgentSpawnTool(options)
