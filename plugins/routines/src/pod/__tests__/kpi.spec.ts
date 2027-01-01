import { describe, expect, it } from 'bun:test'
import { EToolEffect } from '@dltech/atlas-core'

import { routinesPod } from '..'
import { fakeKpis, invokeKpi, kpiRig, latencyKpi } from './kpi-support'
import { textOf } from './support'

const toolOf = () => {
  const { ctx } = kpiRig()
  const tool = routinesPod.tools?.(ctx).find((candidate) => candidate.name === 'routine_kpi')
  if (tool === undefined) throw new Error('no routine_kpi tool')
  return tool
}

const defined = {
  action: 'define',
  key: 'ci-minutes',
  label: 'CI minutes',
  unit: 'min',
  better: 'lower',
  target: 10,
}

const refusedInput = async (input: unknown): Promise<string> => {
  const kpis = fakeKpis()
  const { ctx } = kpiRig(kpis.port)
  const outcome = await invokeKpi({ ctx, input })
  expect(outcome.ok).toBe(false)
  expect(kpis.calls).toEqual([])
  return textOf(outcome)
}

describe('the routine_kpi tool', () => {
  it('writes, and only list is concurrency safe', () => {
    const tool = toolOf()
    expect(tool.effect).toBe(EToolEffect.Write)
    expect(tool.isConcurrencySafe?.({ action: 'list' })).toBe(true)
    for (const action of ['define', 'change', 'remove', 'record']) {
      expect(tool.isConcurrencySafe?.({ action })).toBe(false)
    }
  })

  it('names every action and says how a run is addressed', () => {
    const { description } = toolOf()
    expect(description.length).toBeLessThanOrEqual(1_200)
    for (const action of ['list', 'define', 'change', 'remove', 'record']) {
      expect(description).toContain(`- ${action}`)
    }
    expect(description).toContain('routineId')
  })

  it('list shows each KPI with its key, reading and direction', async () => {
    const { ctx } = kpiRig(fakeKpis({ kpis: [latencyKpi()] }).port)
    const outcome = await invokeKpi({ ctx, input: { action: 'list' } })
    expect(textOf(outcome)).toBe(
      'KPIs:\nlatency (lower is better)  Latency: 12 ms, down 3, better, target at most 10 ms, 2 readings',
    )
  })

  it('list says plainly when there are none', async () => {
    const { ctx } = kpiRig()
    const outcome = await invokeKpi({ ctx, input: { action: 'list' } })
    expect(textOf(outcome)).toBe('This routine has no KPIs.')
  })

  it('passes a routineId only when the caller names one', async () => {
    const kpis = fakeKpis()
    const { ctx } = kpiRig(kpis.port)
    await invokeKpi({ ctx, input: { action: 'list' } })
    await invokeKpi({ ctx, input: { action: 'list', routineId: 'r2' } })
    expect(kpis.calls).toEqual([
      { op: 'list', input: {} },
      { op: 'list', input: { routineId: 'r2' } },
    ])
  })

  it('define sends the definition and the earlier points', async () => {
    const kpis = fakeKpis()
    const { ctx } = kpiRig(kpis.port)
    const points = [
      { at: '2026-12-01', value: 14 },
      { at: '2026-12-02', value: 12 },
    ]
    const outcome = await invokeKpi({ ctx, input: { ...defined, points } })
    expect(kpis.calls).toEqual([
      {
        op: 'define',
        input: {
          key: 'ci-minutes',
          label: 'CI minutes',
          unit: 'min',
          better: 'lower',
          target: 10,
          points,
        },
      },
    ])
    expect(textOf(outcome)).toBe(
      'Defined. ci-minutes (lower is better)  CI minutes: 12 min, down 2, better, target at most 10 min, 2 readings',
    )
  })

  it('change sends only the fields passed, and null clears the target', async () => {
    const kpis = fakeKpis({ kpis: [latencyKpi()] })
    const { ctx } = kpiRig(kpis.port)
    const outcome = await invokeKpi({
      ctx,
      input: { action: 'change', key: 'latency', target: null },
    })
    expect(kpis.calls).toEqual([{ op: 'change', input: { key: 'latency', target: null } }])
    expect(textOf(outcome)).toBe(
      'Changed. latency (lower is better)  Latency: 12 ms, down 3, better, 2 readings',
    )
  })

  it('record adds a value', async () => {
    const kpis = fakeKpis({ kpis: [latencyKpi({ points: [], target: null })] })
    const { ctx } = kpiRig(kpis.port)
    const outcome = await invokeKpi({
      ctx,
      input: { action: 'record', key: 'latency', value: 0 },
    })
    expect(kpis.calls).toEqual([{ op: 'record', input: { key: 'latency', value: 0 } }])
    expect(textOf(outcome)).toBe(
      'Recorded. latency (lower is better)  Latency: 0 ms, first reading, 1 reading',
    )
  })

  it('remove drops the KPI and names what is left', async () => {
    const kpis = fakeKpis({
      kpis: [latencyKpi(), latencyKpi({ key: 'errors', label: 'Errors' })],
    })
    const { ctx } = kpiRig(kpis.port)
    const outcome = await invokeKpi({ ctx, input: { action: 'remove', key: 'latency' } })
    expect(textOf(outcome)).toBe('Removed KPI latency. Left: errors (Errors).')
  })

  it('remove of the last KPI says none is left', async () => {
    const { ctx } = kpiRig(fakeKpis({ kpis: [latencyKpi()] }).port)
    const outcome = await invokeKpi({ ctx, input: { action: 'remove', key: 'latency' } })
    expect(textOf(outcome)).toBe('Removed KPI latency. No KPIs left.')
  })

  it('remove of an unknown key is refused with the existing ones', async () => {
    const { ctx } = kpiRig(fakeKpis({ kpis: [latencyKpi()] }).port)
    const outcome = await invokeKpi({ ctx, input: { action: 'remove', key: 'nope' } })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toBe('This routine has no KPI "nope". Its KPIs: latency (Latency).')
  })

  it("answers the port's refusal as the reason", async () => {
    const { ctx } = kpiRig(fakeKpis({ refusal: 'pass routineId' }).port)
    for (const input of [
      { action: 'list' },
      defined,
      { action: 'change', key: 'latency', label: 'x' },
      { action: 'record', key: 'latency', value: 1 },
      { action: 'remove', key: 'latency' },
    ]) {
      const outcome = await invokeKpi({ ctx, input })
      expect(outcome.ok).toBe(false)
      expect(textOf(outcome)).toBe('pass routineId')
    }
  })

  it('refuses an action without its fields before it reaches the port', async () => {
    expect(await refusedInput({ action: 'define', key: 'a' })).toContain('needs label')
    expect(await refusedInput({ action: 'define', key: 'a', label: 'A' })).toContain('needs better')
    expect(await refusedInput({ action: 'record', key: 'a' })).toContain('needs value')
    expect(await refusedInput({ action: 'remove' })).toContain('needs key')
    expect(await refusedInput({ action: 'change', key: 'a' })).toContain('changes nothing')
  })

  it('refuses a field that the action would drop', async () => {
    expect(await refusedInput({ ...defined, value: 3 })).toContain('takes no value')
    expect(await refusedInput({ action: 'record', key: 'a', value: 1, points: [] })).toContain(
      'takes no points',
    )
    expect(await refusedInput({ action: 'change', key: 'a', value: 1 })).toContain('takes no value')
  })

  it('refuses a key that is not a slug and a point without a date', async () => {
    expect(await refusedInput({ ...defined, key: 'CI Minutes' })).toContain('slug')
    expect(await refusedInput({ ...defined, points: [{ at: 'yesterday', value: 1 }] })).toContain(
      'points',
    )
  })
})
