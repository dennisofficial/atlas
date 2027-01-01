import { beforeEach, describe, expect, it } from 'bun:test'
import { EKpiBetter, ROUTINE_KPI_POINTS } from '@dltech/atlas-core'

import { ControlPlane } from '../../control-plane'
import { RoutineKpiRefusedError } from '../../errors'
import { RoutineNotFoundError } from '../../routine-service'
import { backlogRoutine } from './backlog-support'
import type { ConformanceParams } from './conformance'
import { PROJECT, T0, USER } from './support'

const ROUTINE = { userId: USER, routineId: 'daily' }

const at = (minutes: number): string => new Date(Date.parse(T0) + minutes * 60_000).toISOString()

const draftOf = (key: string) => ({
  key,
  label: `Label ${key}`,
  unit: 'min',
  better: EKpiBetter.Lower,
  target: 5,
})

export function describeControlPlaneRoutineKpis(params: ConformanceParams): void {
  describe(`ControlPlane routine KPIs (${params.name})`, () => {
    let plane: ControlPlane
    let now = 0

    beforeEach(async () => {
      await params.reset()
      await params.seedProject({ projectId: PROJECT, name: 'Atlas' })
      now = 0
      plane = new ControlPlane({ store: params.makeStore(), clock: () => at(now) })
      await plane.createRoutine(backlogRoutine(ROUTINE.routineId))
      await plane.createRoutine(backlogRoutine('other'))
    })

    const define = (key: string) => plane.routineKpis.define({ ...ROUTINE, draft: draftOf(key) })

    const record = (args: { key?: string; value: number; sessionId: string }) =>
      plane.routineKpis.record({ ...ROUTINE, key: args.key ?? 'ci', ...args })

    const readings = async (): Promise<number[]> => {
      const [kpi] = await plane.routineKpis.list(ROUTINE)
      return (kpi?.points ?? []).map((point) => point.value)
    }

    it('defines a KPI with no reading, for the owner of the routine only', async () => {
      await define('ci')

      expect(await plane.routineKpis.list(ROUTINE)).toEqual([{ ...draftOf('ci'), points: [] }])
      await expect(plane.routineKpis.list({ ...ROUTINE, userId: 'user-2' })).rejects.toThrow(
        RoutineNotFoundError,
      )
      await expect(
        plane.routineKpis.define({ ...ROUTINE, userId: 'user-2', draft: draftOf('x') }),
      ).rejects.toThrow(RoutineNotFoundError)
      expect(await plane.routineKpis.list({ ...ROUTINE, routineId: 'other' })).toEqual([])
    })

    it('refuses a fourth KPI and names the three that exist', async () => {
      for (const key of ['a', 'b', 'c']) await define(key)

      const refused = define('d')

      await expect(refused).rejects.toThrow(RoutineKpiRefusedError)
      await expect(define('d')).rejects.toThrow('a (Label a), b (Label b), c (Label c)')
      expect(await plane.routineKpis.list(ROUTINE)).toHaveLength(3)
    })

    it('keeps the limit when two calls define at once', async () => {
      for (const key of ['a', 'b']) await define(key)

      const results = await Promise.allSettled([define('c'), define('d')])

      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
      expect(await plane.routineKpis.list(ROUTINE)).toHaveLength(3)
    })

    it('refuses a second KPI under the same key and a key that is not a slug', async () => {
      await define('ci')

      await expect(define('ci')).rejects.toThrow('use change')
      await expect(define('Not A Slug')).rejects.toThrow('slug')
    })

    it('keeps one reading per session and replaces it when recorded again', async () => {
      await define('ci')
      now = 1
      await record({ value: 9, sessionId: 's1' })
      now = 2
      await record({ value: 7, sessionId: 's2' })
      now = 3
      const kpi = await record({ value: 8, sessionId: 's1' })

      expect(kpi.points).toEqual([
        { at: at(2), value: 7 },
        { at: at(3), value: 8 },
      ])
      expect(await readings()).toEqual([7, 8])
    })

    it('answers with the newest readings of each KPI, oldest first', async () => {
      await define('ci')
      await define('second')
      for (let index = 1; index <= ROUTINE_KPI_POINTS + 2; index += 1) {
        now = index
        await record({ value: index, sessionId: `s${index}` })
        await record({ key: 'second', value: -index, sessionId: `s${index}` })
      }

      const [first, second] = await plane.routineKpis.list(ROUTINE)

      expect(first?.points).toHaveLength(ROUTINE_KPI_POINTS)
      expect(first?.points[0]?.value).toBe(3)
      expect(first?.points.at(-1)?.value).toBe(ROUTINE_KPI_POINTS + 2)
      expect(second?.points).toHaveLength(ROUTINE_KPI_POINTS)
      expect(second?.points[0]?.value).toBe(-3)
    })

    it('refuses an unknown key and lists the ones that exist', async () => {
      await define('ci')

      await expect(record({ key: 'nope', value: 1, sessionId: 's1' })).rejects.toThrow(
        'no KPI "nope". Its KPIs: ci (Label ci).',
      )
    })

    it('moves earlier readings in with a definition and refuses a future one', async () => {
      const kpi = await plane.routineKpis.define({
        ...ROUTINE,
        draft: draftOf('ci'),
        points: [
          { at: '2026-10-02', value: 2 },
          { at: '2026-10-01', value: 1 },
        ],
      })

      expect(kpi.points).toEqual([
        { at: '2026-10-01T00:00:00.000Z', value: 1 },
        { at: '2026-10-02T00:00:00.000Z', value: 2 },
      ])
      await expect(
        plane.routineKpis.define({
          ...ROUTINE,
          draft: draftOf('late'),
          points: [{ at: '2030-01-01', value: 1 }],
        }),
      ).rejects.toThrow('in the future')
      expect(await plane.routineKpis.list(ROUTINE)).toHaveLength(1)
    })

    it('keeps readings of the same instant in the order they were recorded', async () => {
      await define('ci')
      const values = Array.from({ length: ROUTINE_KPI_POINTS + 2 }, (_, index) => index)
      for (const value of values) await record({ value, sessionId: `s${value}` })

      expect(await readings()).toEqual(values.slice(-ROUTINE_KPI_POINTS))

      await record({ value: 100, sessionId: 's5' })

      expect((await readings()).at(-1)).toBe(100)
    })

    it('keeps earlier readings of one date in the order they were given', async () => {
      const values = Array.from({ length: ROUTINE_KPI_POINTS + 2 }, (_, index) => index)
      await plane.routineKpis.define({
        ...ROUTINE,
        draft: draftOf('ci'),
        points: values.map((value) => ({ at: '2026-10-01', value })),
      })

      expect(await readings()).toEqual(values.slice(-ROUTINE_KPI_POINTS))
    })

    it('puts a new reading after an earlier one that is dated ahead', async () => {
      await plane.routineKpis.define({
        ...ROUTINE,
        draft: draftOf('ci'),
        points: [{ at: at(60), value: 1 }],
      })
      await record({ value: 2, sessionId: 's1' })

      expect(await readings()).toEqual([1, 2])
    })

    it('changes a definition and keeps its readings', async () => {
      await define('ci')
      await record({ value: 3, sessionId: 's1' })

      const changed = await plane.routineKpis.change({
        ...ROUTINE,
        key: 'ci',
        patch: { label: 'Build time', unit: 's', better: EKpiBetter.Higher, target: null },
      })

      expect(changed).toEqual({
        key: 'ci',
        label: 'Build time',
        unit: 's',
        better: EKpiBetter.Higher,
        target: null,
        points: [{ at: at(0), value: 3 }],
      })
      expect(await plane.routineKpis.list(ROUTINE)).toEqual([changed])
    })

    it('removes a KPI with its readings and frees its place', async () => {
      for (const key of ['ci', 'b', 'c']) await define(key)
      await record({ value: 3, sessionId: 's1' })

      const removed = await plane.routineKpis.remove({ ...ROUTINE, key: 'ci' })
      const again = await plane.routineKpis.remove({ ...ROUTINE, key: 'ci' })
      await define('ci')

      expect(removed.removed).toBe(true)
      expect(again.removed).toBe(false)
      expect(again.kpis.map((kpi) => kpi.key)).toEqual(['b', 'c'])
      const [, , fresh] = await plane.routineKpis.list(ROUTINE)
      expect(fresh?.points).toEqual([])
    })

    it('writes once for a retried call', async () => {
      const receipt = (stepKey: string) => ({ threadId: 'thread', stepKey })
      const defineOnce = () =>
        plane.routineKpis.define({
          ...ROUTINE,
          draft: draftOf('ci'),
          points: [{ at: '2026-10-01', value: 1 }],
          receipt: receipt('define-1'),
        })
      const first = await defineOnce()
      const recordOnce = () =>
        plane.routineKpis.record({
          ...ROUTINE,
          key: 'ci',
          value: 4,
          sessionId: 's1',
          receipt: receipt('record-1'),
        })

      expect(await defineOnce()).toEqual(first)
      const recorded = await recordOnce()
      now = 10
      expect(await recordOnce()).toEqual(recorded)
      expect(await readings()).toEqual([1, 4])
    })

    it('deletes the KPIs and readings with their routine', async () => {
      await define('ci')
      await record({ value: 3, sessionId: 's1' })

      await plane.deleteRoutine({ routineId: ROUTINE.routineId, userId: USER })
      await plane.createRoutine(backlogRoutine(ROUTINE.routineId))

      expect(await plane.routineKpis.list(ROUTINE)).toEqual([])
      await define('ci')
      expect(await readings()).toEqual([])
    })

    it('gives the KPIs of many routines at once', async () => {
      await define('ci')
      await record({ value: 3, sessionId: 's1' })

      const kpis = await plane.routineKpis.ofRoutines([ROUTINE.routineId, 'other', 'absent'])

      expect([...kpis.keys()]).toEqual([ROUTINE.routineId])
      expect(kpis.get(ROUTINE.routineId)?.[0]?.points).toEqual([{ at: at(0), value: 3 }])
    })

    it('announces each change to the project of the routine', async () => {
      const heard = () => params.routineChanges(PROJECT)
      const before = await heard()
      await define('ci')
      expect(await heard()).toBe(before + 1)
      await record({ value: 3, sessionId: 's1' })
      expect(await heard()).toBe(before + 2)
      await plane.routineKpis.change({ ...ROUTINE, key: 'ci', patch: { label: 'Other' } })
      await plane.routineKpis.remove({ ...ROUTINE, key: 'ci' })
      expect(await heard()).toBe(before + 4)
      await plane.routineKpis.remove({ ...ROUTINE, key: 'ci' })
      expect(await heard()).toBe(before + 4)
    })
  })
}
