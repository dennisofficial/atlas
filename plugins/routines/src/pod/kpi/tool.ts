import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { changeKpi, defineKpi, listKpis, recordKpi, removeKpi } from './actions'
import { ROUTINE_KPI_DESCRIPTION } from './description'
import { ERoutineKpiAction, type RoutineKpiInput, routineKpiInputSchema } from './schema'

export class RoutineKpiTool extends SchemaTool<typeof routineKpiInputSchema> {
  readonly name = 'routine_kpi'
  readonly description = ROUTINE_KPI_DESCRIPTION
  readonly effect = EToolEffect.Write
  override readonly isConcurrencySafe = (input: RoutineKpiInput) =>
    input.action === ERoutineKpiAction.List
  readonly inputSchema = routineKpiInputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
  }: ToolRun<typeof routineKpiInputSchema>): Promise<ToolOutcome> {
    const call = { ctx: this.ctx, input }
    switch (input.action) {
      case ERoutineKpiAction.List:
        return listKpis(call)
      case ERoutineKpiAction.Define:
        return defineKpi(call)
      case ERoutineKpiAction.Change:
        return changeKpi(call)
      case ERoutineKpiAction.Remove:
        return removeKpi(call)
      case ERoutineKpiAction.Record:
        return recordKpi(call)
    }
  }
}
