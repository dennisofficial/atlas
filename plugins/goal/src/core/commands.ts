import { defineCommand, ECommandGroup, ECommandRunsIn, type TextArgs } from '@dltech/atlas-commands'
import { z } from 'zod'

export enum EGoalAction {
  Set = 'set',
  Show = 'show',
  Clear = 'clear',
}

export const goalArgs = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal(EGoalAction.Set), text: z.string().min(1) }),
  z.strictObject({ action: z.literal(EGoalAction.Show) }),
  z.strictObject({ action: z.literal(EGoalAction.Clear) }),
])

export type GoalArgs = z.output<typeof goalArgs>

export const goalFromText = (argumentText: string): TextArgs => {
  const text = argumentText.trim()
  if (text === '') return { ok: true, args: { action: EGoalAction.Show } }
  if (text === 'clear') return { ok: true, args: { action: EGoalAction.Clear } }
  return { ok: true, args: { action: EGoalAction.Set, text } }
}

export const goal = defineCommand({
  spec: {
    name: 'goal',
    summary: 'Set, show or clear the goal of this thread',
    group: ECommandGroup.Session,
    argumentHint: '[text | clear]',
    args: goalArgs,
    runsIn: ECommandRunsIn.Host,
    fromText: goalFromText,
  },
})

export const goalCommands = [goal]
