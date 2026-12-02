import { describe, expect, it } from 'bun:test'

import { ECompactionAnchor, foldHostState, initialHostState } from '@dltech/atlas-core'

import { GOAL_VIEW, goalView } from '../view'
import { MAIN_THREAD, recordOf } from './fixture'

const openGoalAfter = (events: Parameters<typeof foldHostState>[0]['events']) =>
  foldHostState({ state: initialHostState, events, views: [goalView] }).pluginViews[GOAL_VIEW]

describe('the goal view across history edits', () => {
  it('keeps the goal open after a summary covers the event that set it', () => {
    const set = recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'ship goal mode' })
    const summary = recordOf({
      type: 'history-summarised',
      fromSeq: set.seq,
      throughSeq: set.seq,
      anchor: ECompactionAnchor.Prefix,
      summary: 'earlier work',
    })

    expect(openGoalAfter([set, summary])).toEqual({
      goalId: 'goal-1',
      text: 'ship goal mode',
      threadId: MAIN_THREAD,
    })
  })

  it('drops the goal when a rewind removes the event that set it', () => {
    const before = recordOf({ type: 'goal-shown', goalId: 'goal-0', text: 'none' })
    const set = recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'ship goal mode' })
    const rewind = recordOf({ type: 'history-rewound', toSeq: before.seq })

    expect(openGoalAfter([before, set, rewind]) ?? null).toBeNull()
  })
})
