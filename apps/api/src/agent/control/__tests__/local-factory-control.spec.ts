import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EJobKind } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { localFactoryOf } from '../local-factory-control'

const USER = 'usr_1'
const PROJECT = 'prj_1'
const TIMEZONE = 'Europe/London'

describe('localFactoryOf', () => {
  const database = useTestDatabase()
  const { db } = database()
  const plane = new ControlPlane({ store: new PostgresControlStore(db) })
  const control = localFactoryOf({ db, plane })

  const openSession = async (args: {
    sessionId: string
    projectId: string | null
  }): Promise<string> => {
    const threadId = `${args.sessionId}-thread`
    await plane.createSession({
      sessionId: args.sessionId,
      userId: USER,
      projectId: args.projectId,
      title: args.sessionId,
      mainThreadId: threadId,
    })
    return threadId
  }

  beforeEach(async () => {
    await seedUser({ db, id: USER })
    await db.orm.public.Project.create({
      id: PROJECT,
      name: PROJECT,
      ownerUserId: USER,
      createdById: USER,
      repo: 'acme/shop',
    })
  })

  it('turns the factory of the session project on, off and back', async () => {
    const threadId = await openSession({ sessionId: 'plain', projectId: PROJECT })

    expect((await control.read({ threadId })).factory).toBeNull()

    const on = await control.turnOn({
      threadId,
      timezone: TIMEZONE,
      jobs: [{ kind: EJobKind.TestHealth }],
    })
    expect(on.factory).toEqual({ enabled: true })
    expect(on.jobs.map((job) => job.routine.jobKind)).toEqual([EJobKind.TestHealth])

    expect((await control.turnOff({ threadId })).factory).toEqual({ enabled: false })
    expect((await control.change({ threadId, openWorkLimit: 7 })).openWorkLimit).toBe(7)
  })

  it('answers a replayed add with the job it added', async () => {
    const threadId = await openSession({ sessionId: 'plain', projectId: PROJECT })
    await control.turnOn({ threadId, timezone: TIMEZONE, jobs: [] })
    const call = {
      threadId,
      stepKey: 'call-1.factory.addJob',
      timezone: TIMEZONE,
      kind: EJobKind.Docs,
    }

    const first = await control.addJob(call)
    const replay = await control.addJob(call)

    expect(replay).toEqual(first)
    expect((await control.read({ threadId })).jobs).toHaveLength(1)
  })

  it('writes nothing when a turn on is replayed after a pause or a delete', async () => {
    const threadId = await openSession({ sessionId: 'plain', projectId: PROJECT })
    const call = {
      threadId,
      stepKey: 'call-1.factory.turnOn',
      timezone: TIMEZONE,
      jobs: [
        { kind: EJobKind.TestHealth, enabled: true },
        { kind: EJobKind.Simplify, enabled: true },
      ],
    }
    const [testHealth, simplify] = (await control.turnOn(call)).jobs
    await plane.updateRoutine({
      routineId: testHealth?.routine.routineId ?? '',
      userId: USER,
      patch: { enabled: false },
      at: new Date().toISOString(),
    })
    await plane.deleteRoutine({ routineId: simplify?.routine.routineId ?? '', userId: USER })

    const replay = await control.turnOn(call)

    expect(replay.jobs.map((job) => [job.routine.jobKind, job.routine.enabled])).toEqual([
      [EJobKind.TestHealth, false],
    ])
  })

  it('writes nothing when a turn off or a change is replayed', async () => {
    const threadId = await openSession({ sessionId: 'plain', projectId: PROJECT })
    const turnOn = { threadId, timezone: TIMEZONE, jobs: [] }
    const off = { threadId, stepKey: 'call-2.factory.turnOff' }
    const change = { threadId, stepKey: 'call-3.factory.change', openWorkLimit: 5 }
    await control.turnOn(turnOn)
    await control.turnOff(off)
    await control.change(change)
    await control.turnOn({ ...turnOn, openWorkLimit: 8 })

    await control.turnOff(off)
    const replay = await control.change(change)

    expect([replay.factory?.enabled, replay.openWorkLimit]).toEqual([true, 8])
  })

  it('says why it refused', async () => {
    const threadId = await openSession({ sessionId: 'plain', projectId: PROJECT })

    await expect(control.change({ threadId, openWorkLimit: 2 })).rejects.toThrow('has no factory')
  })

  it('refuses a session with no project', async () => {
    const threadId = await openSession({ sessionId: 'loose', projectId: null })

    await expect(control.read({ threadId })).rejects.toThrow('has no Atlas Cloud project')
  })
})
