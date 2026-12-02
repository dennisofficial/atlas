import {
  EPluginViewEvents,
  type PluginViewFold,
  type RecordEvent,
  type ThreadId,
} from '@dltech/atlas-core'

export const GOAL_VIEW = 'goal'

export type OpenGoal = { goalId: string; text: string; threadId: ThreadId }

export const foldOpenGoal = (state: OpenGoal | null, event: RecordEvent): OpenGoal | null => {
  if (event.type === 'goal-set') {
    return { goalId: event.goalId, text: event.text, threadId: event.threadId }
  }
  if (event.type !== 'goal-completed' && event.type !== 'goal-cleared') return state
  if (state === null || state.goalId !== event.goalId) return state
  return null
}

export const openGoalOf = (events: readonly RecordEvent[]): OpenGoal | null =>
  events.reduce<OpenGoal | null>(foldOpenGoal, null)

export const goalView: PluginViewFold<OpenGoal | null> = {
  name: GOAL_VIEW,
  initial: null,
  fold: foldOpenGoal,
  events: EPluginViewEvents.Surviving,
  probes: [
    [{ type: 'goal-set', goalId: 'goal-1', text: 'ship it' }],
    [
      { type: 'goal-set', goalId: 'goal-1', text: 'ship it' },
      { type: 'goal-completed', goalId: 'goal-1', summary: 'shipped' },
    ],
  ],
}
