import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { GOAL_VIEW, type OpenGoal } from '../core/view'

export const GOAL_COMPLETE_TOOL = 'goal_complete'

export type GoalToolContext = Pick<PluginPodContext, 'view' | 'append'>

const inputSchema = z.strictObject({ summary: z.string().min(1) })

export class GoalCompleteTool extends SchemaTool<typeof inputSchema> {
  readonly name = GOAL_COMPLETE_TOOL
  readonly description = "Mark the thread's goal as met, with a one-line summary."
  readonly effect = EToolEffect.Write
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: GoalToolContext) {
    super()
  }

  protected override async run({ input }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    const goal = this.ctx.view<OpenGoal | null>(GOAL_VIEW)
    if (goal === null) return { ok: false, reason: 'No goal is open.' }
    await this.ctx.append([{ type: 'goal-completed', goalId: goal.goalId, summary: input.summary }])
    return { ok: true, output: { goalId: goal.goalId }, modelText: 'Goal completed.' }
  }
}
