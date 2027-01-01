import { toThreadId } from '@dltech/atlas-core'
import type { PluginPodContext, PodRoutineKpis } from '@dltech/atlas-plugin-sdk'
import type { RoutineKpi } from '@dltech/atlas-protocol'

import { routinesPod } from '..'
import { fakeRoutines, rig } from './support'

export const latencyKpi = (patch: Partial<RoutineKpi> = {}): RoutineKpi => ({
  key: 'latency',
  label: 'Latency',
  unit: 'ms',
  better: 'lower' as RoutineKpi['better'],
  target: 10,
  points: [
    { at: '2026-12-01T00:00:00.000Z', value: 15 },
    { at: '2026-12-02T00:00:00.000Z', value: 12 },
  ],
  ...patch,
})

export const fakeKpis = (
  args: { kpis?: readonly RoutineKpi[]; refusal?: string } = {},
): { port: PodRoutineKpis; calls: { op: string; input: unknown }[] } => {
  const rows = new Map((args.kpis ?? []).map((kpi) => [kpi.key, kpi]))
  const calls: { op: string; input: unknown }[] = []
  const called = (op: string, input: unknown) => {
    if (args.refusal !== undefined) throw new Error(args.refusal)
    calls.push({ op, input })
  }
  const existing = (key: string): RoutineKpi => {
    const row = rows.get(key)
    if (row === undefined) throw new Error(`no KPI ${key}`)
    return row
  }
  const port: PodRoutineKpis = {
    list: async (input) => {
      called('list', input)
      return [...rows.values()]
    },
    define: async (input) => {
      called('define', input)
      const row: RoutineKpi = {
        key: input.key,
        label: input.label,
        unit: input.unit ?? '',
        better: input.better,
        target: input.target ?? null,
        points: [...(input.points ?? [])],
      }
      rows.set(row.key, row)
      return row
    },
    change: async (input) => {
      called('change', input)
      const { key, routineId: _routineId, target, label, unit, better } = input
      const kept = existing(key)
      const row: RoutineKpi = {
        ...kept,
        label: label ?? kept.label,
        unit: unit ?? kept.unit,
        better: better ?? kept.better,
        target: target === undefined ? kept.target : target,
      }
      rows.set(key, row)
      return row
    },
    record: async (input) => {
      called('record', input)
      const kept = existing(input.key)
      const row = {
        ...kept,
        points: [...kept.points, { at: '2027-01-01T00:00:00.000Z', value: input.value }],
      }
      rows.set(row.key, row)
      return row
    },
    remove: async (input) => {
      called('remove', input)
      const removed = rows.delete(input.key)
      return { removed, kpis: [...rows.values()] }
    },
  }
  return { port, calls }
}

export const kpiRig = (kpis: PodRoutineKpis = fakeKpis().port) =>
  rig({ ...fakeRoutines().port, kpis })

export const invokeKpi = async (args: { ctx: PluginPodContext; input: unknown }) => {
  const tool = routinesPod.tools?.(args.ctx).find((candidate) => candidate.name === 'routine_kpi')
  if (tool === undefined) throw new Error('no routine_kpi tool')
  return tool.invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: '/work',
    threadId: toThreadId('t1'),
  })
}
