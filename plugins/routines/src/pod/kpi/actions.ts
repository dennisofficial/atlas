import { routineKpiViewOf, unknownKpiRefusal, type ToolOutcome } from '@dltech/atlas-core'
import type { PluginPodContext, PodRoutineKpis } from '@dltech/atlas-plugin-sdk'
import type { RoutineKpi } from '@dltech/atlas-protocol'

import { done, failed, routineRefusal } from '../outcome'
import type { RoutineKpiInput } from './schema'

type KpiRun = { ctx: PluginPodContext; input: RoutineKpiInput }

const lineFor = (kpi: RoutineKpi): string => {
  const { summary } = routineKpiViewOf(kpi)
  const readings = kpi.points.length === 1 ? '1 reading' : `${kpi.points.length} readings`
  const counted = kpi.points.length === 0 ? '' : `, ${readings}`
  return `${kpi.key} (${kpi.better} is better)  ${summary}${counted}`
}

const targetOf = (input: RoutineKpiInput) =>
  input.routineId === undefined ? {} : { routineId: input.routineId }

const given = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('a required field is missing')
  return value
}

const definitionOf = (input: RoutineKpiInput) => ({
  ...(input.label === undefined ? {} : { label: input.label }),
  ...(input.unit === undefined ? {} : { unit: input.unit }),
  ...(input.better === undefined ? {} : { better: input.better }),
  ...(input.target === undefined ? {} : { target: input.target }),
})

const kpiRun = async (
  args: KpiRun & { run: (kpis: PodRoutineKpis) => Promise<ToolOutcome> },
): Promise<ToolOutcome> => {
  try {
    return await args.run(args.ctx.control.routines.kpis)
  } catch (error) {
    return routineRefusal(error)
  }
}

const written = (args: { word: string; kpi: RoutineKpi }): ToolOutcome =>
  done({ text: `${args.word}. ${lineFor(args.kpi)}`, output: args.kpi })

export const listKpis = (args: KpiRun) =>
  kpiRun({
    ...args,
    run: async (port) => {
      const kpis = await port.list(targetOf(args.input))
      return done({
        text:
          kpis.length === 0
            ? 'This routine has no KPIs.'
            : `KPIs:\n${kpis.map(lineFor).join('\n')}`,
        output: { kpis },
      })
    },
  })

export const defineKpi = (args: KpiRun) =>
  kpiRun({
    ...args,
    run: async (port) => {
      const { input } = args
      const kpi = await port.define({
        ...targetOf(input),
        ...definitionOf(input),
        key: given(input.key),
        label: given(input.label),
        better: given(input.better),
        ...(input.points === undefined ? {} : { points: input.points }),
      })
      return written({ word: 'Defined', kpi })
    },
  })

export const changeKpi = (args: KpiRun) =>
  kpiRun({
    ...args,
    run: async (port) => {
      const { input } = args
      const kpi = await port.change({
        ...targetOf(input),
        ...definitionOf(input),
        key: given(input.key),
      })
      return written({ word: 'Changed', kpi })
    },
  })

export const recordKpi = (args: KpiRun) =>
  kpiRun({
    ...args,
    run: async (port) => {
      const { input } = args
      const kpi = await port.record({
        ...targetOf(input),
        key: given(input.key),
        value: given(input.value),
      })
      return written({ word: 'Recorded', kpi })
    },
  })

export const removeKpi = (args: KpiRun) =>
  kpiRun({
    ...args,
    run: async (port) => {
      const key = given(args.input.key)
      const { removed, kpis } = await port.remove({ ...targetOf(args.input), key })
      if (!removed) return failed(unknownKpiRefusal({ key, kpis }))
      const names = kpis.map((kpi) => `${kpi.key} (${kpi.label})`).join(', ')
      const left = kpis.length === 0 ? 'No KPIs left.' : `Left: ${names}.`
      return done({ text: `Removed KPI ${key}. ${left}`, output: { removed, kpis } })
    },
  })
