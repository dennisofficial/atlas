import type { Routine } from '@dltech/atlas-protocol'

export const ROUTINE_DEFAULT_MODEL_LABEL = 'Account default'
export const ROUTINE_RECENT_RUN_LIMIT = 6

export type RoutineModelLine = { label: string; details: readonly string[] }

export const routineModelLineOf = (args: {
  routine: Pick<Routine, 'model' | 'effort' | 'fast'>
  models: readonly { id: string; label: string }[]
}): RoutineModelLine => {
  const { routine, models } = args
  const label =
    routine.model === null
      ? ROUTINE_DEFAULT_MODEL_LABEL
      : (models.find((model) => model.id === routine.model)?.label ?? routine.model)
  const details = [
    ...(routine.effort === null ? [] : [`${routine.effort} effort`]),
    ...(routine.fast === true ? ['fast'] : []),
  ]
  return { label, details }
}
