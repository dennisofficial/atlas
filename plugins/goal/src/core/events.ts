import type { PluginEventBody } from '@dltech/atlas-core'
import { z } from 'zod'

export const GOAL_SET = 'goal-set'
export const GOAL_SHOWN = 'goal-shown'
export const GOAL_COMPLETED = 'goal-completed'
export const GOAL_CLEARED = 'goal-cleared'

export type GoalSet = { type: 'goal-set'; goalId: string; text: string }
export type GoalShown = { type: 'goal-shown'; goalId: string; text: string }
export type GoalCompleted = { type: 'goal-completed'; goalId: string; summary: string }
export type GoalCleared = { type: 'goal-cleared'; goalId: string }

declare module '@dltech/atlas-core' {
  interface PluginEventBodies {
    'goal-set': GoalSet
    'goal-shown': GoalShown
    'goal-completed': GoalCompleted
    'goal-cleared': GoalCleared
  }
}

export const goalSetSchema: z.ZodType<GoalSet> = z.object({
  type: z.literal(GOAL_SET),
  goalId: z.string().min(1),
  text: z.string().min(1),
})

export const goalShownSchema: z.ZodType<GoalShown> = z.object({
  type: z.literal(GOAL_SHOWN),
  goalId: z.string().min(1),
  text: z.string().min(1),
})

export const goalCompletedSchema: z.ZodType<GoalCompleted> = z.object({
  type: z.literal(GOAL_COMPLETED),
  goalId: z.string().min(1),
  summary: z.string().min(1),
})

export const goalClearedSchema: z.ZodType<GoalCleared> = z.object({
  type: z.literal(GOAL_CLEARED),
  goalId: z.string().min(1),
})

export const goalEvents = [
  goalSetSchema,
  goalShownSchema,
  goalCompletedSchema,
  goalClearedSchema,
] as const satisfies readonly z.ZodType<PluginEventBody>[]
