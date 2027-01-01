import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { addFactoryJob, changeFactory, readFactory, turnOffFactory, turnOnFactory } from './actions'
import { FACTORY_DESCRIPTION } from './description'
import { EFactoryAction, type FactoryInput, factoryInputSchema } from './schema'

export class FactoryTool extends SchemaTool<typeof factoryInputSchema> {
  readonly name = 'factory'
  readonly description = FACTORY_DESCRIPTION
  readonly effect = EToolEffect.Write
  override readonly isConcurrencySafe = (input: FactoryInput) =>
    input.action === EFactoryAction.Read
  readonly inputSchema = factoryInputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
  }: ToolRun<typeof factoryInputSchema>): Promise<ToolOutcome> {
    const call = { ctx: this.ctx, input }
    switch (input.action) {
      case EFactoryAction.Read:
        return readFactory(call)
      case EFactoryAction.On:
        return turnOnFactory(call)
      case EFactoryAction.Off:
        return turnOffFactory(call)
      case EFactoryAction.Change:
        return changeFactory(call)
      case EFactoryAction.AddJob:
        return addFactoryJob(call)
    }
  }
}
