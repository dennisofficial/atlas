import { describe, expect, it } from 'bun:test'

import { GOAL_VIEW, foldOpenGoal, goalView, openGoalOf } from '../view'
import { MAIN_THREAD, OTHER_THREAD, recordOf } from './fixture'

const goalSet = (args: { goalId: string; text: string; threadId?: typeof MAIN_THREAD }) =>
  recordOf({ type: 'goal-set', goalId: args.goalId, text: args.text }, args.threadId)

describe('the goal view', () => {
  it('has no goal before the log sets one', () => {
    expect(goalView.name).toBe(GOAL_VIEW)
    expect(goalView.initial).toBeNull()
    expect(openGoalOf([])).toBeNull()
  })

  it('opens the goal with the thread that set it', () => {
    const goal = openGoalOf([goalSet({ goalId: 'goal-1', text: 'ship goal mode' })])

    expect(goal).toEqual({ goalId: 'goal-1', text: 'ship goal mode', threadId: MAIN_THREAD })
  })

  it('replaces the open goal when a later goal is set', () => {
    const goal = openGoalOf([
      goalSet({ goalId: 'goal-1', text: 'first' }),
      goalSet({ goalId: 'goal-2', text: 'second', threadId: OTHER_THREAD }),
    ])

    expect(goal).toEqual({ goalId: 'goal-2', text: 'second', threadId: OTHER_THREAD })
  })

  it('closes the goal when the open goal completes', () => {
    const goal = openGoalOf([
      goalSet({ goalId: 'goal-1', text: 'ship goal mode' }),
      recordOf({ type: 'goal-completed', goalId: 'goal-1', summary: 'shipped' }),
    ])

    expect(goal).toBeNull()
  })

  it('closes the goal when the open goal is cleared', () => {
    const goal = openGoalOf([
      goalSet({ goalId: 'goal-1', text: 'ship goal mode' }),
      recordOf({ type: 'goal-cleared', goalId: 'goal-1' }),
    ])

    expect(goal).toBeNull()
  })

  it('ignores a completion for another goal', () => {
    const goal = openGoalOf([
      goalSet({ goalId: 'goal-1', text: 'ship goal mode' }),
      recordOf({ type: 'goal-completed', goalId: 'goal-9', summary: 'not this one' }),
    ])

    expect(goal).toEqual({ goalId: 'goal-1', text: 'ship goal mode', threadId: MAIN_THREAD })
  })

  it('ignores a clearing for another goal', () => {
    const goal = openGoalOf([
      goalSet({ goalId: 'goal-1', text: 'ship goal mode' }),
      recordOf({ type: 'goal-cleared', goalId: 'goal-9' }),
    ])

    expect(goal).not.toBeNull()
  })

  it('ignores a completion on an empty log', () => {
    const state = foldOpenGoal(
      null,
      recordOf({ type: 'goal-completed', goalId: 'goal-1', summary: 'x' }),
    )

    expect(state).toBeNull()
  })
})
