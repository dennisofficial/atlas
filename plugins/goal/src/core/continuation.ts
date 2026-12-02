import type { EventDraft, PluginEventBody, ThreadId } from '@dltech/atlas-core'

import type { OpenGoal } from './view'

export const GOAL_NUDGE_STEPS = 1_000_000

export const GOAL_SET_LABEL = 'goal set'
export const GOAL_CONTINUED_LABEL = 'goal continued'

export type GoalDraft = EventDraft | PluginEventBody

export const goalNudgeText = ({ text }: { text: string }): string =>
  `Goal: ${text}\n\nKeep working toward this goal. When it is met, call goal_complete with a one-line summary.`

const goalNudgeDraftOf = ({ text, label }: { text: string; label: string }): EventDraft => ({
  type: 'nudge',
  label,
  text: goalNudgeText({ text }),
  lifetimeSteps: GOAL_NUDGE_STEPS,
})

export const goalSetDraftsOf = (args: { goalId: string; text: string }): readonly GoalDraft[] => [
  { type: 'goal-set', goalId: args.goalId, text: args.text },
  goalNudgeDraftOf({ text: args.text, label: GOAL_SET_LABEL }),
]

export const continuationDraftsOf = (args: {
  goal: OpenGoal | null
  threadId: ThreadId
}): readonly EventDraft[] => {
  if (args.goal === null || args.goal.threadId !== args.threadId) return []
  return [goalNudgeDraftOf({ text: args.goal.text, label: GOAL_CONTINUED_LABEL })]
}
