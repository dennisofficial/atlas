import { describe, expect, it } from 'bun:test'

import type { RecordEvent } from '@dltech/atlas-core'
import { hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'

import { goalCoreSlots } from '../../core'
import { MAIN_THREAD, recordOf } from '../../core/__tests__/fixture'
import { GOAL_COMPLETE_TOOL, type GoalToolContext, GoalCompleteTool } from '../complete-tool'

const views = hostViewsOf({ hostViews: goalCoreSlots.hostViews, resources: [] })

const contextOf = (log: readonly RecordEvent[]) => {
  const appended: unknown[] = []
  const ctx: GoalToolContext = {
    ...podLogOf({ views, events: () => log }),
    append: async (drafts) => {
      appended.push(...drafts)
    },
  }
  return { ctx, appended }
}

const invoke = async (ctx: GoalToolContext, input: unknown) =>
  await new GoalCompleteTool(ctx).invoke({
    input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: '/w',
    threadId: MAIN_THREAD,
  })

describe('the goal_complete tool', () => {
  it('completes the open goal with the summary', async () => {
    const { ctx, appended } = contextOf([
      recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'ship goal mode' }),
    ])

    const outcome = await invoke(ctx, { summary: 'shipped goal mode' })

    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.modelText).toBe('Goal completed.')
    expect(appended).toEqual([
      { type: 'goal-completed', goalId: 'goal-1', summary: 'shipped goal mode' },
    ])
  })

  it('refuses when no goal is open, and appends nothing', async () => {
    const { ctx, appended } = contextOf([])

    const outcome = await invoke(ctx, { summary: 'shipped goal mode' })

    expect(outcome).toEqual({ ok: false, reason: 'No goal is open.' })
    expect(appended).toEqual([])
  })

  it('refuses when the open goal was already completed', async () => {
    const { ctx } = contextOf([
      recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'ship goal mode' }),
      recordOf({ type: 'goal-completed', goalId: 'goal-1', summary: 'shipped' }),
    ])

    const outcome = await invoke(ctx, { summary: 'again' })

    expect(outcome.ok).toBe(false)
  })

  it('refuses an empty summary', async () => {
    const { ctx } = contextOf([
      recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'ship goal mode' }),
    ])

    const outcome = await invoke(ctx, { summary: '' })

    expect(outcome.ok).toBe(false)
    expect(outcome.ok ? '' : outcome.reason).toContain(GOAL_COMPLETE_TOOL)
  })

  it('names the tool and its one-line description', () => {
    const { ctx } = contextOf([])
    const tool = new GoalCompleteTool(ctx)

    expect(tool.name).toBe('goal_complete')
    expect(tool.description).toBe("Mark the thread's goal as met, with a one-line summary.")
  })
})
