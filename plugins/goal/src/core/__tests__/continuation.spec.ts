import { describe, expect, it } from 'bun:test'

import {
  GOAL_CONTINUED_LABEL,
  GOAL_NUDGE_STEPS,
  GOAL_SET_LABEL,
  continuationDraftsOf,
  goalNudgeText,
  goalSetDraftsOf,
} from '../continuation'
import type { OpenGoal } from '../view'
import { MAIN_THREAD, OTHER_THREAD } from './fixture'

const open: OpenGoal = { goalId: 'goal-1', text: 'ship goal mode', threadId: MAIN_THREAD }

describe('the goal nudge text', () => {
  it('names the goal and the tool that closes it', () => {
    const text = goalNudgeText({ text: 'ship goal mode' })

    expect(text).toContain('Goal: ship goal mode')
    expect(text).toContain('goal_complete')
  })
})

describe('the drafts that set the goal', () => {
  it('records the goal before the nudge that starts the work', () => {
    expect(goalSetDraftsOf({ goalId: 'goal-1', text: 'ship goal mode' })).toEqual([
      { type: 'goal-set', goalId: 'goal-1', text: 'ship goal mode' },
      {
        type: 'nudge',
        label: GOAL_SET_LABEL,
        text: goalNudgeText({ text: 'ship goal mode' }),
        lifetimeSteps: GOAL_NUDGE_STEPS,
      },
    ])
  })
})

describe('the drafts that continue the goal', () => {
  it('continues an open goal of the same thread', () => {
    expect(continuationDraftsOf({ goal: open, threadId: MAIN_THREAD })).toEqual([
      {
        type: 'nudge',
        label: GOAL_CONTINUED_LABEL,
        text: goalNudgeText({ text: 'ship goal mode' }),
        lifetimeSteps: GOAL_NUDGE_STEPS,
      },
    ])
  })

  it('appends nothing when no goal is open', () => {
    expect(continuationDraftsOf({ goal: null, threadId: MAIN_THREAD })).toEqual([])
  })

  it('appends nothing for a turn on another thread', () => {
    expect(continuationDraftsOf({ goal: open, threadId: OTHER_THREAD })).toEqual([])
  })
})
