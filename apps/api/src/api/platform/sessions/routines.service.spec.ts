import { describe, expect, it } from 'bun:test'

import { NotFoundException } from '@nestjs/common'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { EKpiBetter, EPublisher } from '@dltech/atlas-core'

import type { ProjectAccess } from './project-access'
import { RoutinesService } from './routines.service'

const row = {
  routineId: 'r1',
  userId: 'u1',
  projectId: 'p1',
  name: 'standup',
  prompt: 'post the standup',
  cron: '0 9 * * 1-5',
  timezone: 'Europe/London',
  once: false,
  publisher: EPublisher.Operator,
  jobKind: null,
  enabled: true,
  modelRef: null,
  modelEffort: null,
  modelFast: null,
  nextRunAt: '2026-11-20T09:00:00.000Z',
  lastRunAt: null,
  lastSessionId: null,
  createdAt: '2026-11-19T10:00:00.000Z',
  updatedAt: '2026-11-19T10:00:00.000Z',
}

const serviceOf = (readRoutine: ControlPlane['readRoutine']): RoutinesService =>
  new RoutinesService(
    { readRoutine, routineKpis: { ofRoutines: async () => new Map() } } as unknown as ControlPlane,
    {} as unknown as ProjectAccess,
  )

const withKpi = async () => {
  const plane = new ControlPlane({ store: new InMemoryControlStore() })
  await plane.createRoutine(row)
  await plane.createRoutine({ ...row, routineId: 'r2', name: 'sweep' })
  await plane.routineKpis.define({
    userId: 'u1',
    routineId: 'r1',
    draft: { key: 'latency', label: 'Latency', unit: 'ms', better: EKpiBetter.Lower },
    points: [{ at: '2026-11-01', value: 12 }],
  })
  const service = new RoutinesService(plane, {} as unknown as ProjectAccess)
  return { service, plane }
}

describe('RoutinesService KPIs', () => {
  it('lists each routine with its KPIs, and none as an empty list', async () => {
    const { service } = await withKpi()
    const { routines } = await service.list({ userId: 'u1', projectId: 'p1' })
    const kpisOf = (routineId: string) =>
      routines.find((routine) => routine.routineId === routineId)?.kpis
    expect(kpisOf('r1')).toMatchObject([
      { key: 'latency', label: 'Latency', unit: 'ms', target: null, points: [{ value: 12 }] },
    ])
    expect(kpisOf('r2')).toEqual([])
  })

  it('reads one routine with its KPIs', async () => {
    const { service } = await withKpi()
    const routine = await service.get({ userId: 'u1', routineId: 'r1' })
    expect(routine.kpis?.map((kpi) => kpi.key)).toEqual(['latency'])
  })

  it('removes a KPI once, then says there was none', async () => {
    const { service } = await withKpi()
    const call = { userId: 'u1', routineId: 'r1', key: 'latency' }
    expect(await service.removeKpi(call)).toEqual({ removed: true })
    expect(await service.removeKpi(call)).toEqual({ removed: false })
  })

  it('answers not found when another user removes a KPI', async () => {
    const { service } = await withKpi()
    await expect(
      service.removeKpi({ userId: 'u2', routineId: 'r1', key: 'latency' }),
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})

describe('RoutinesService.get', () => {
  it('returns one routine with its full prompt', async () => {
    const service = serviceOf(async ({ routineId, userId }) =>
      routineId === 'r1' && userId === 'u1' ? row : undefined,
    )
    const routine = await service.get({ userId: 'u1', routineId: 'r1', projectId: 'p1' })
    expect(routine.prompt).toBe('post the standup')
    expect(routine.nextRunAt).toBe('2026-11-20T09:00:00.000Z')
  })

  it('answers not found for an id the project does not have', async () => {
    const service = serviceOf(async () => undefined)
    await expect(service.get({ userId: 'u1', routineId: 'gone' })).rejects.toBeInstanceOf(
      NotFoundException,
    )
  })

  it('answers not found for a routine of another project', async () => {
    const service = serviceOf(async () => row)
    await expect(
      service.get({ userId: 'u1', routineId: 'r1', projectId: 'p2' }),
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})
