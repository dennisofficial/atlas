import {
  factoryJobInputSchema,
  factoryRepositorySchema,
  factoryTurnOnInputSchema,
} from '@dltech/atlas-protocol'
import { z } from 'zod'

export enum EFactoryAction {
  Read = 'read',
  On = 'on',
  Off = 'off',
  Change = 'change',
  AddJob = 'add_job',
}

const { shape: job } = factoryJobInputSchema
const { shape: turnOn } = factoryTurnOnInputSchema

const factoryInputBase = z.strictObject({
  action: z.enum(EFactoryAction),
  timezone: turnOn.timezone.optional(),
  jobs: turnOn.jobs.optional(),
  repositories: z.array(factoryRepositorySchema).max(20).optional(),
  openWorkLimit: turnOn.openWorkLimit,
  kind: job.kind.optional(),
  name: job.name,
  instructions: job.instructions,
  cron: job.cron,
  enabled: job.enabled,
  model: job.model,
  effort: job.effort,
  fast: job.fast,
})

export type FactoryInput = z.output<typeof factoryInputBase>

const REQUIRED: Record<EFactoryAction, readonly (keyof FactoryInput)[]> = {
  [EFactoryAction.Read]: [],
  [EFactoryAction.On]: ['timezone', 'jobs'],
  [EFactoryAction.Off]: [],
  [EFactoryAction.Change]: [],
  [EFactoryAction.AddJob]: ['timezone', 'kind'],
}

export const factoryInputSchema = factoryInputBase.superRefine((input, ctx) => {
  for (const field of REQUIRED[input.action]) {
    if (input[field] !== undefined) continue
    ctx.addIssue({
      code: 'custom',
      path: [field],
      message: `action "${input.action}" needs ${field}`,
    })
  }
  const changesNothing = input.repositories === undefined && input.openWorkLimit === undefined
  if (input.action === EFactoryAction.Change && changesNothing) {
    ctx.addIssue({
      code: 'custom',
      message: 'action "change" changes nothing: pass repositories or openWorkLimit',
    })
  }
})
