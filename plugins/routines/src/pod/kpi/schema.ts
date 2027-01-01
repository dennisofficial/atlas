import {
  EKpiBetter,
  kpiPointSchema,
  MAX_IMPORTED_KPI_POINTS,
  routineKpiKeySchema,
  routineKpiLabelSchema,
  routineKpiUnitSchema,
} from '@dltech/atlas-core'
import { z } from 'zod'

export enum ERoutineKpiAction {
  List = 'list',
  Define = 'define',
  Change = 'change',
  Remove = 'remove',
  Record = 'record',
}

const routineKpiInputBase = z.strictObject({
  action: z.enum(ERoutineKpiAction),
  routineId: z.string().min(1).optional(),
  key: routineKpiKeySchema.optional(),
  label: routineKpiLabelSchema.optional(),
  unit: routineKpiUnitSchema.optional(),
  better: z.enum(EKpiBetter).optional(),
  target: z.number().nullable().optional(),
  points: z.array(kpiPointSchema).max(MAX_IMPORTED_KPI_POINTS).optional(),
  value: z.number().optional(),
})

export type RoutineKpiInput = z.output<typeof routineKpiInputBase>

type Field = Exclude<keyof RoutineKpiInput, 'action'>

const CHANGED: readonly Field[] = ['label', 'unit', 'better', 'target']

const REQUIRED: Record<ERoutineKpiAction, readonly Field[]> = {
  [ERoutineKpiAction.List]: [],
  [ERoutineKpiAction.Define]: ['key', 'label', 'better'],
  [ERoutineKpiAction.Change]: ['key'],
  [ERoutineKpiAction.Remove]: ['key'],
  [ERoutineKpiAction.Record]: ['key', 'value'],
}

const TAKEN: Record<ERoutineKpiAction, readonly Field[]> = {
  [ERoutineKpiAction.List]: ['routineId'],
  [ERoutineKpiAction.Define]: ['routineId', 'key', ...CHANGED, 'points'],
  [ERoutineKpiAction.Change]: ['routineId', 'key', ...CHANGED],
  [ERoutineKpiAction.Remove]: ['routineId', 'key'],
  [ERoutineKpiAction.Record]: ['routineId', 'key', 'value'],
}

const fieldsPassed = (input: RoutineKpiInput): Field[] =>
  routineKpiInputBase
    .keyof()
    .options.filter((field) => field !== 'action' && input[field] !== undefined) as Field[]

export const routineKpiInputSchema = routineKpiInputBase.superRefine((input, ctx) => {
  const refuse = (message: string) => ctx.addIssue({ code: 'custom', message })
  for (const field of REQUIRED[input.action]) {
    if (input[field] === undefined) refuse(`action "${input.action}" needs ${field}`)
  }
  for (const field of fieldsPassed(input)) {
    if (!TAKEN[input.action].includes(field)) {
      refuse(`action "${input.action}" takes no ${field}`)
    }
  }
  if (
    input.action === ERoutineKpiAction.Change &&
    CHANGED.every((field) => input[field] === undefined)
  ) {
    refuse(`action "change" changes nothing: pass at least one of ${CHANGED.join(', ')}`)
  }
})
