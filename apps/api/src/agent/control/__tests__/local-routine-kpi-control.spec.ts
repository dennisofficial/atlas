import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EKpiBetter, EPublisher } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { localRoutineKpisOf } from '../local-routine-kpi-control'

const USER = 'usr_1'
const PROJECT = 'prj_1'
const OTHER_PROJECT = 'prj_2'
const ROUTINE = 'rtn_sweep'
const NOW = '2027-01-01T10:00:00.000Z'

const latency = { key: 'latency', label: 'Latency', unit: 'ms', better: EKpiBetter.Lower }

describe('localRoutineKpisOf', () => {
  const database = useTestDatabase()
  const { db } = database()
  const plane = new ControlPlane({ store: new PostgresControlStore(db) })
  const control = localRoutineKpisOf({ db, plane })

  const openSession = async (args: {
    sessionId: string
    projectId?: string | null
    routineId?: string
  }): Promise<string> => {
    const threadId = `${args.sessionId}-thread`
    await plane.createSession({
      sessionId: args.sessionId,
      userId: USER,
      projectId: args.projectId === undefined ? PROJECT : args.projectId,
      title: `Title ${args.sessionId}`,
      mainThreadId: threadId,
      routineId: args.routineId,
    })
    return threadId
  }

  const openRun = (sessionId: string) => openSession({ sessionId, routineId: ROUTINE })

  const valuesOf = async (threadId: string) =>
    (await control.list({ threadId }))[0]?.points.map((point) => point.value)

  beforeEach(async () => {
    await seedUser({ db, id: USER })
    for (const id of [PROJECT, OTHER_PROJECT]) {
      await db.orm.public.Project.create({
        id,
        name: id,
        ownerUserId: USER,
        createdById: USER,
        repo: null,
      })
    }
    await plane.createRoutine({
      routineId: ROUTINE,
      userId: USER,
      projectId: PROJECT,
      name: 'Sweep',
      prompt: 'look for work',
      cron: '0 5 * * *',
      timezone: 'UTC',
      once: false,
      publisher: EPublisher.Operator,
      jobKind: null,
      enabled: true,
      modelRef: null,
      modelEffort: null,
      modelFast: null,
      nextRunAt: NOW,
      lastRunAt: null,
      lastSessionId: null,
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  it('acts on the routine of the run without a routineId', async () => {
    const threadId = await openRun('run')

    await control.define({ threadId, ...latency })
    await control.record({ threadId, key: 'latency', value: 14 })
    await control.change({ threadId, key: 'latency', target: 10 })

    expect(await control.list({ threadId })).toMatchObject([
      { key: 'latency', label: 'Latency', unit: 'ms', target: 10, points: [{ value: 14 }] },
    ])
  })

  it('keeps one reading per session, and one per run', async () => {
    const first = await openRun('run-1')
    const second = await openRun('run-2')
    await control.define({ threadId: first, ...latency })

    await control.record({ threadId: first, key: 'latency', value: 14 })
    await control.record({ threadId: first, key: 'latency', value: 13 })
    await control.record({ threadId: second, key: 'latency', value: 12 })

    expect(await valuesOf(first)).toEqual([13, 12])
  })

  it('moves earlier history in, and a replayed define writes once', async () => {
    const threadId = await openRun('run')
    const call = {
      threadId,
      ...latency,
      stepKey: 'call-1.routineKpis.define',
      points: [
        { at: '2026-12-01', value: 20 },
        { at: '2026-12-02', value: 18 },
      ],
    }

    const first = await control.define(call)
    const replay = await control.define(call)

    expect(replay).toEqual(first)
    expect(await valuesOf(threadId)).toEqual([20, 18])
  })

  it('answers a replayed record with the recorded result', async () => {
    const threadId = await openRun('run')
    await control.define({ threadId, ...latency })
    const call = { threadId, key: 'latency', value: 5, stepKey: 'call-1.routineKpis.record' }

    const first = await control.record(call)
    await control.record({ threadId, key: 'latency', value: 7 })
    const replay = await control.record(call)

    expect(replay).toEqual(first)
    expect(await valuesOf(threadId)).toEqual([7])
  })

  it('records for the session when a nested thread calls', async () => {
    const main = await openRun('run')
    await db.orm.public.Thread.create({
      id: 'nested',
      sessionId: 'run',
      headSeq: 0,
      headHash: '',
      visibility: 'visible',
      createdAt: new Date(NOW),
    })
    await control.define({ threadId: main, ...latency })
    await control.record({ threadId: main, key: 'latency', value: 1 })

    await control.record({ threadId: 'nested', key: 'latency', value: 2 })

    expect(await valuesOf(main)).toEqual([2])
  })

  it('needs a routineId outside a run', async () => {
    const threadId = await openSession({ sessionId: 'plain' })

    await expect(control.list({ threadId })).rejects.toThrow('pass routineId')
    await control.define({ threadId, routineId: ROUTINE, ...latency })
    await control.record({ threadId, routineId: ROUTINE, key: 'latency', value: 3 })

    expect(await control.list({ threadId, routineId: ROUTINE })).toMatchObject([
      { key: 'latency', points: [{ value: 3 }] },
    ])
  })

  it('refuses a routine of another project', async () => {
    const threadId = await openSession({ sessionId: 'elsewhere', projectId: OTHER_PROJECT })

    await expect(control.list({ threadId, routineId: ROUTINE })).rejects.toThrow(
      'routine not found',
    )
    await expect(control.define({ threadId, routineId: ROUTINE, ...latency })).rejects.toThrow(
      'routine not found',
    )
  })

  it('refuses a session with no project', async () => {
    const threadId = await openSession({ sessionId: 'loose', projectId: null })

    await expect(control.list({ threadId, routineId: ROUTINE })).rejects.toThrow(
      'has no Atlas Cloud project',
    )
  })

  it('refuses an unknown key with the ones that exist', async () => {
    const threadId = await openRun('run')
    await control.define({ threadId, ...latency })

    await expect(control.record({ threadId, key: 'errors', value: 1 })).rejects.toThrow(
      'This routine has no KPI "errors". Its KPIs: latency (Latency).',
    )
  })

  it('removes a KPI, and says when there was none', async () => {
    const threadId = await openRun('run')
    await control.define({ threadId, ...latency })

    const missed = await control.remove({ threadId, key: 'errors' })
    const removed = await control.remove({ threadId, key: 'latency' })

    expect(missed).toMatchObject({ removed: false, kpis: [{ key: 'latency' }] })
    expect(removed).toEqual({ removed: true, kpis: [] })
  })
})
