import { beforeEach, describe, expect, it } from 'bun:test'
import { EJobKind, JOB_TEMPLATES } from '@dltech/atlas-core'

import {
  type FactoryConformanceParams,
  type FactoryHarness,
  factoryHarnessOf,
  turnOn,
} from './conformance-factory'
import { PROJECT, T0, USER } from './support'

const SCOPE = { userId: USER, projectId: PROJECT }
const STARTS_ON = JOB_TEMPLATES.filter((template) => template.startsOn).map(
  (template) => template.kind,
)

const receipt = (stepKey: string) => ({ threadId: 'thread', stepKey })

export function describeControlPlaneFactoryRepeats(params: FactoryConformanceParams): void {
  describe(`ControlPlane factory repeats (${params.name})`, () => {
    let harness: FactoryHarness

    beforeEach(async () => {
      harness = await factoryHarnessOf(params)
    })

    const routines = () => harness.plane.listRoutines(SCOPE)
    const kinds = async () => (await routines()).map((row) => row.jobKind).toSorted()

    const routineOfKind = async (kind: EJobKind) => {
      const row = (await routines()).find((entry) => entry.jobKind === kind)
      if (row === undefined) throw new Error(`no ${kind} job`)
      return row
    }

    const pause = async (kind: EJobKind) => {
      const { routineId } = await routineOfKind(kind)
      await harness.plane.updateRoutine({
        routineId,
        userId: USER,
        patch: { enabled: false },
        at: T0,
      })
    }

    const remove = async (kind: EJobKind) => {
      const { routineId } = await routineOfKind(kind)
      await harness.plane.deleteRoutine({ routineId, userId: USER })
    }

    it('keeps a paused job paused until the list says it is on', async () => {
      await turnOn(harness)
      await pause(EJobKind.TestHealth)

      await turnOn(harness, { jobs: [{ kind: EJobKind.TestHealth, cron: '0 3 * * *' }] })
      const kept = await routineOfKind(EJobKind.TestHealth)

      expect([kept.enabled, kept.cron]).toEqual([false, '0 3 * * *'])

      await turnOn(harness, { jobs: [{ kind: EJobKind.TestHealth, enabled: true }] })

      expect((await routineOfKind(EJobKind.TestHealth)).enabled).toBe(true)
    })

    it('keeps the time zone of a job when its schedule is changed', async () => {
      await turnOn(harness, { timezone: 'Asia/Tokyo' })

      await turnOn(harness, {
        timezone: 'America/New_York',
        jobs: [
          { kind: EJobKind.TestHealth, cron: '0 3 * * *' },
          { kind: EJobKind.Speed, cron: '0 3 * * *' },
        ],
      })

      const kept = await routineOfKind(EJobKind.TestHealth)
      expect([kept.timezone, kept.cron, kept.nextRunAt]).toEqual([
        'Asia/Tokyo',
        '0 3 * * *',
        '2026-11-02T18:00:00.000Z',
      ])
      expect((await routineOfKind(EJobKind.Speed)).timezone).toBe('America/New_York')
    })

    it('turns on a new listed job that does not say whether it is on', async () => {
      await turnOn(harness, { jobs: [{ kind: EJobKind.Docs }, { kind: EJobKind.Speed }] })

      expect((await routines()).map((row) => [row.jobKind, row.enabled])).toEqual([
        [EJobKind.Docs, true],
        [EJobKind.Speed, true],
      ])
    })

    it('gives a first factory without a list the jobs that start on', async () => {
      await turnOn(harness, { jobs: undefined })

      expect(await kinds()).toEqual(STARTS_ON.toSorted())
      expect((await routines()).every((row) => row.enabled)).toBe(true)
    })

    it('brings back no deleted job when turned on again without a list', async () => {
      await turnOn(harness, { jobs: undefined })
      await remove(EJobKind.Simplify)
      await pause(EJobKind.TestHealth)
      await harness.plane.factory.turnOff(SCOPE)

      const view = await turnOn(harness, { jobs: undefined })

      expect(view.factory).toEqual({ enabled: true })
      expect(await kinds()).toEqual(
        STARTS_ON.filter((kind) => kind !== EJobKind.Simplify).toSorted(),
      )
      expect((await routineOfKind(EJobKind.TestHealth)).enabled).toBe(false)
    })

    it('writes nothing when a turn on is replayed after a pause and a delete', async () => {
      const call = { receipt: receipt('call-1.factory.turnOn') }
      await turnOn(harness, call)
      await pause(EJobKind.TestHealth)
      await remove(EJobKind.Simplify)
      await harness.plane.factory.turnOff(SCOPE)

      const replay = await turnOn(harness, call)

      expect(replay.factory).toEqual({ enabled: false })
      expect(await kinds()).not.toContain(EJobKind.Simplify)
      expect((await routineOfKind(EJobKind.TestHealth)).enabled).toBe(false)
    })

    it('writes nothing when a turn off or a change is replayed', async () => {
      await turnOn(harness)
      const off = { ...SCOPE, receipt: receipt('call-2.factory.turnOff') }
      const change = { ...SCOPE, openWorkLimit: 5, receipt: receipt('call-3.factory.change') }
      await harness.plane.factory.turnOff(off)
      await harness.plane.factory.change(change)
      await turnOn(harness, { openWorkLimit: 8 })

      await harness.plane.factory.turnOff(off)
      const replay = await harness.plane.factory.change(change)

      expect(replay.factory).toEqual({ enabled: true })
      expect(replay.openWorkLimit).toBe(8)
    })
  })
}
