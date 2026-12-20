import {
  EToolEffect,
  SchemaTool,
  TOUCHES_PATHS_IT_CANNOT_NAME,
  type RecordEvent,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { z } from 'zod'

import type { SubAgentRuns } from './runner'

export const SPAWN_TOOL_NAME = 'agent_spawn'

export type AgentSpawnOutput = { agentId: string; threadId: string }

export const spawnSchema = z
  .object({
    brief: z
      .string()
      .min(1)
      .describe('The full task for the sub-agent. It has no access to this conversation.'),
  })
  .strict()

class AgentSpawnTool extends SchemaTool<typeof spawnSchema> {
  readonly name = SPAWN_TOOL_NAME
  readonly description =
    'Start a fresh child agent on one self-contained task. It works in the background and its ' +
    'final message arrives as a notice that starts your next turn. The child starts with its own ' +
    'model, tools, system prompt and approval policy, and no memory of this conversation. Give ' +
    'it the whole brief; it cannot ask follow-up questions.'
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = spawnSchema
  override readonly pathFields = TOUCHES_PATHS_IT_CANNOT_NAME

  constructor(
    private readonly args: {
      runs: SubAgentRuns
      events: () => readonly RecordEvent[]
    },
  ) {
    super()
  }

  protected override async run(args: ToolRun<typeof spawnSchema>): Promise<ToolOutcome> {
    if (args.signal.aborted) return { ok: false, reason: 'the spawn was interrupted' }
    const result = this.args.runs.spawn({
      idempotencyKey: args.idempotencyKey,
      brief: args.input.brief,
      projectDirectory: args.projectDirectory,
      events: this.args.events(),
    })
    if (!result.ok) return { ok: false, reason: result.reason }
    const { receipt } = result
    return {
      ok: true,
      output: { agentId: receipt.agentId, threadId: receipt.threadId } satisfies AgentSpawnOutput,
      modelText: receipt.modelText,
    }
  }
}

export const agentSpawnTool = (args: {
  runs: SubAgentRuns
  events: () => readonly RecordEvent[]
}): SchemaTool<typeof spawnSchema> => new AgentSpawnTool(args)
