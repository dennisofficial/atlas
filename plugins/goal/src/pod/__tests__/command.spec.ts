import { describe, expect, it } from 'bun:test'

import type { CommandContext } from '@dltech/atlas-commands'
import type { EventDraft, PluginEventBody, RecordBody, RecordEvent } from '@dltech/atlas-core'

import { GOAL_SET_LABEL, GOAL_NUDGE_STEPS, goalNudgeText } from '../../core/continuation'
import { MAIN_THREAD, recordOf } from '../../core/__tests__/fixture'
import { openGoalOf } from '../../core/view'
import { REFUSAL_NO_GOAL, goalHandlerOf } from '../command'

type Appended = EventDraft | RecordBody | PluginEventBody

const run = async (args: { args: unknown; log?: readonly RecordEvent[] | undefined }) => {
  const appended: Appended[] = []
  const context: CommandContext<unknown> = {
    args: args.args,
    sessionId: 'ses_1',
    inboxId: 7,
    visibleEvents: () => [],
    logEvents: () => [],
    runningChildren: () => 0,
    runningAgents: () => [],
    append: async (drafts) => {
      appended.push(...drafts)
    },
    log: () => undefined,
  }
  const result = await goalHandlerOf(() => openGoalOf(args.log ?? []))(context)
  return { result, appended }
}

const openGoalLog = (): RecordEvent[] => [
  recordOf({ type: 'goal-set', goalId: 'goal-4', text: 'ship goal mode' }),
]

describe('the goal pod command', () => {
  it('sets the goal and starts the work', async () => {
    const { result, appended } = await run({ args: { action: 'set', text: 'ship goal mode' } })

    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([
      { type: 'goal-set', goalId: 'goal-7', text: 'ship goal mode' },
      {
        type: 'nudge',
        label: GOAL_SET_LABEL,
        text: goalNudgeText({ text: 'ship goal mode' }),
        lifetimeSteps: GOAL_NUDGE_STEPS,
      },
    ])
  })

  it('shows the open goal as an event', async () => {
    const { result, appended } = await run({ args: { action: 'show' }, log: openGoalLog() })

    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([{ type: 'goal-shown', goalId: 'goal-4', text: 'ship goal mode' }])
  })

  it('refuses to show a goal when none is open', async () => {
    const { result, appended } = await run({ args: { action: 'show' } })

    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NO_GOAL })
    expect(appended).toEqual([])
  })

  it('clears the open goal', async () => {
    const { result, appended } = await run({ args: { action: 'clear' }, log: openGoalLog() })

    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([{ type: 'goal-cleared', goalId: 'goal-4' }])
  })

  it('refuses to clear a goal when none is open', async () => {
    const { result, appended } = await run({ args: { action: 'clear' } })

    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_NO_GOAL })
    expect(appended).toEqual([])
  })

  it('clears the goal a second command left open on the same thread', async () => {
    const { result, appended } = await run({
      args: { action: 'clear' },
      log: [
        recordOf({ type: 'goal-set', goalId: 'goal-1', text: 'old' }, MAIN_THREAD),
        recordOf({ type: 'goal-cleared', goalId: 'goal-1' }, MAIN_THREAD),
        recordOf({ type: 'goal-set', goalId: 'goal-4', text: 'new' }, MAIN_THREAD),
      ],
    })

    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([{ type: 'goal-cleared', goalId: 'goal-4' }])
  })

  it('refuses arguments that do not parse', async () => {
    const { result } = await run({ args: { action: 'set', text: '' } })

    expect(result.kind).toBe('refused')
  })
})
