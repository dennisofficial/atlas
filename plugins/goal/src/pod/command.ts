import type { CommandHandler } from '@dltech/atlas-commands'

import { EGoalAction, goalArgs } from '../core/commands'
import { goalSetDraftsOf } from '../core/continuation'
import type { OpenGoal } from '../core/view'

export const REFUSAL_NO_GOAL = 'No goal is set.'

export const goalIdOf = (inboxId: number): string => `goal-${inboxId}`

export const goalHandlerOf =
  (openGoal: () => OpenGoal | null): CommandHandler<unknown> =>
  async ({ args, inboxId, append }) => {
    const parsed = goalArgs.safeParse(args)
    if (!parsed.success) return { kind: 'refused', reason: parsed.error.message }
    const open = openGoal()
    switch (parsed.data.action) {
      case EGoalAction.Set:
        await append(goalSetDraftsOf({ goalId: goalIdOf(inboxId), text: parsed.data.text }))
        return { kind: 'done' }
      case EGoalAction.Clear:
        if (open === null) return { kind: 'refused', reason: REFUSAL_NO_GOAL }
        await append([{ type: 'goal-cleared', goalId: open.goalId }])
        return { kind: 'done' }
      case EGoalAction.Show:
        if (open === null) return { kind: 'refused', reason: REFUSAL_NO_GOAL }
        await append([{ type: 'goal-shown', goalId: open.goalId, text: open.text }])
        return { kind: 'done' }
    }
  }
