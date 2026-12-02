import { EStage } from '@dltech/atlas-core'
import { EMPTY_POD, type PodSlot } from '@dltech/atlas-plugin-sdk'

import { goal } from '../core/commands'
import { continuationDraftsOf } from '../core/continuation'
import { GOAL_VIEW, type OpenGoal } from '../core/view'
import { goalHandlerOf } from './command'
import { GOAL_COMPLETE_TOOL, GoalCompleteTool } from './complete-tool'

export { GOAL_COMPLETE_TOOL, GoalCompleteTool } from './complete-tool'

export const GOAL_TOOLS = [GOAL_COMPLETE_TOOL] as const

export const goalPod: PodSlot = {
  ...EMPTY_POD,
  tools: (ctx) => [new GoalCompleteTool(ctx)],
  hooks: (ctx) => ({
    afterTurn: [
      {
        name: 'goal.continue',
        order: { stage: EStage.Policy, nudge: 10 },
        run: async ({ threadId }) => ({
          drafts: continuationDraftsOf({
            goal: ctx.view<OpenGoal | null>(GOAL_VIEW),
            threadId,
          }),
        }),
      },
    ],
  }),
  commands: (ctx) =>
    new Map([[goal.inboxKind, goalHandlerOf(() => ctx.view<OpenGoal | null>(GOAL_VIEW))]]),
  childDeny: [GOAL_COMPLETE_TOOL],
  prompts: [],
}
