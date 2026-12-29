import { ControlPlane, type ControlSessionRow } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { ESandboxCostProvider, startHoldUntil } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { ESandboxStatus } from '@dltech/atlas-protocol'
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'

import { BackgroundWork } from '../../../_core/ports/background-work'
import { Agent37InstanceStatus, type Agent37InstanceObservation } from './agent37-instance-status'
import { Agent37StatusRefreshService } from './agent37-status-refresh.service'

const SESSION = 'ses_refresh'
const USER = 'usr_refresh'
const INSTANCE = 'ins_refresh'
const AT_START = '2026-12-03T19:24:00.000Z'
const RUN_AGE_MS = 3_600_000

type Deferred = { resolve: (value: Agent37InstanceObservation | undefined) => void }

class FakeInstanceStatus extends Agent37InstanceStatus {
  reads = 0
  answer: Agent37InstanceObservation | undefined = undefined
  private pending: Deferred[] = []
  private begun: (() => void) | undefined = undefined

  async read(): Promise<Agent37InstanceObservation | undefined> {
    this.reads += 1
    return this.answer
  }

  async readDeferred(): Promise<Agent37InstanceObservation | undefined> {
    this.reads += 1
    this.begun?.()
    return new Promise((resolve) => {
      this.pending.push({ resolve })
    })
  }

  started(): Promise<void> {
    if (this.reads > 0) return Promise.resolve()
    return new Promise((resolve) => {
      this.begun = resolve
    })
  }

  release(index = 0): void {
    const entry = this.pending[index]
    if (entry === undefined) throw new Error('no deferred read is waiting')
    this.pending.splice(index, 1)
    entry.resolve(this.answer)
  }
}

class RecordingBackgroundWork extends BackgroundWork {
  private readonly work: Promise<unknown>[] = []

  keepAlive(work: Promise<unknown>): void {
    this.work.push(work)
  }

  async settled(): Promise<void> {
    for (;;) {
      const work = [...this.work]
      await Promise.all(work)
      if (work.length === this.work.length) return
    }
  }
}

const seedSession = async (): Promise<void> => {
  await db.orm.public.Session.create({
    id: SESSION,
    userId: USER,
    mainThreadId: `thr_${SESSION}`,
    nextInboxId: 1,
    createdAt: new Date(AT_START),
    modelRef: 'anthropic/claude-haiku-4-5',
    modelEffort: 'medium',
    modelFast: false,
    credentialSource: 'platform',
    sandboxInstanceId: INSTANCE,
  })
}

const seedOpenRun = async (): Promise<void> => {
  await db.orm.public.SandboxRun.create({
    id: 'run-refresh',
    sessionId: SESSION,
    userId: USER,
    provider: ESandboxCostProvider.Agent37,
    sandboxInstanceId: INSTANCE,
    vcpus: 4,
    memoryGb: 8,
    diskGb: 32,
    startedAt: new Date(Date.now() - RUN_AGE_MS),
    endedAt: null,
  })
}

type Rig = {
  service: Agent37StatusRefreshService
  plane: ControlPlane
  instances: FakeInstanceStatus
  background: RecordingBackgroundWork
  sessionOf: () => Promise<ControlSessionRow>
  storedStatusAt: () => Promise<string | null>
}

const setup = async (args: {
  status?: ESandboxStatus | undefined
  statusAgeMs?: number
  deferred?: boolean
}): Promise<Rig> => {
  const plane = new ControlPlane({ store: new PostgresControlStore(db) })
  await seedSession()
  if (args.status !== undefined) {
    const at = new Date(Date.now() - (args.statusAgeMs ?? 0)).toISOString()
    await plane.setSandboxStatus({ sandboxInstanceId: INSTANCE, status: args.status, at })
  }
  const instances = new FakeInstanceStatus()
  if (args.deferred === true) instances.read = instances.readDeferred.bind(instances)
  const background = new RecordingBackgroundWork()
  const service = new Agent37StatusRefreshService(plane, instances, background)
  return {
    service,
    plane,
    instances,
    background,
    sessionOf: async () => {
      const session = await plane.readSession({ sessionId: SESSION })
      if (session === undefined) throw new Error('the seeded session is gone')
      return session
    },
    storedStatusAt: async () =>
      (await plane.readSession({ sessionId: SESSION }))?.sandboxStatusAt ?? null,
  }
}

const wakeNow = (rig: Rig): Promise<unknown> =>
  rig.plane.revoke({
    sessionId: SESSION,
    wantsHolder: true,
    holdUntil: startHoldUntil({ now: Date.now() }),
  })

describe('Agent37StatusRefreshService', () => {
  useTestDatabase()

  afterEach(() => setSystemTime())

  it('replaces a stale waking status with what agent37 reports', async () => {
    const rig = await setup({ status: ESandboxStatus.Waking, statusAgeMs: 25_000 })
    rig.instances.answer = { status: ESandboxStatus.Running }

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    const session = await rig.sessionOf()
    expect(rig.instances.reads).toBe(1)
    expect(session.sandboxStatus).toBe(ESandboxStatus.Running)
    expect(Date.parse(session.sandboxStatusAt ?? '')).toBeGreaterThan(Date.parse(AT_START))
  })

  it('leaves a fresh status alone', async () => {
    const rig = await setup({ status: ESandboxStatus.Waking, statusAgeMs: 5_000 })
    rig.instances.answer = { status: ESandboxStatus.Running }

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    expect(rig.instances.reads).toBe(0)
    expect((await rig.sessionOf()).sandboxStatus).toBe(ESandboxStatus.Waking)
  })

  it('reads agent37 at most once per window for one session', async () => {
    const rig = await setup({ status: ESandboxStatus.Waking, statusAgeMs: 25_000 })
    rig.instances.answer = { status: ESandboxStatus.Running }

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()
    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    expect(rig.instances.reads).toBe(1)
  })

  it('does not rewrite a status agent37 agrees with', async () => {
    const rig = await setup({ status: ESandboxStatus.Waking, statusAgeMs: 25_000 })
    rig.instances.answer = { status: ESandboxStatus.Waking }
    const at = await rig.storedStatusAt()

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    expect(await rig.storedStatusAt()).toBe(at)
  })

  it('writes the status_reason agent37 reports', async () => {
    const rig = await setup({ status: ESandboxStatus.Waking, statusAgeMs: 25_000 })
    rig.instances.answer = { status: ESandboxStatus.Waking, reason: 'boot timed out' }

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    expect((await rig.sessionOf()).sandboxStatusReason).toBe('boot timed out')
  })

  it.each([
    [ESandboxStatus.Sleeping, true],
    [ESandboxStatus.Stopped, true],
    [ESandboxStatus.Deleted, false],
  ])('on a %s report, closes the open run: %s', async (status, closed) => {
    const rig = await setup({ status: ESandboxStatus.Waking, statusAgeMs: 25_000 })
    await seedOpenRun()
    rig.instances.answer = { status }

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    const runs = await db.orm.public.SandboxRun.where({ sessionId: SESSION }).all()
    expect(runs).toHaveLength(1)
    expect(runs[0]?.endedAt !== null).toBe(closed)
  })

  it('reads a sleeping pod once the lease carries a wake intent', async () => {
    const rig = await setup({ status: ESandboxStatus.Sleeping, statusAgeMs: 300_000 })
    await wakeNow(rig)
    rig.instances.answer = { status: ESandboxStatus.Running }

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    expect(rig.instances.reads).toBe(1)
    expect((await rig.sessionOf()).sandboxStatus).toBe(ESandboxStatus.Running)
  })

  it('leaves a sleeping pod alone once its hold has expired and no holder is live', async () => {
    const rig = await setup({ status: ESandboxStatus.Sleeping, statusAgeMs: 300_000 })
    await rig.plane.revoke({
      sessionId: SESSION,
      wantsHolder: false,
      holdUntil: new Date(Date.now() - 1_000).toISOString(),
    })
    rig.instances.answer = { status: ESandboxStatus.Running }

    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.background.settled()

    expect(rig.instances.reads).toBe(0)
    expect((await rig.sessionOf()).sandboxStatus).toBe(ESandboxStatus.Sleeping)
  })

  it('reads right after a wake request even for a status that is not stale yet', async () => {
    const rig = await setup({ status: ESandboxStatus.Sleeping, statusAgeMs: 300_000 })
    rig.instances.answer = { status: ESandboxStatus.Running }

    rig.service.wakeRequested({ session: await rig.sessionOf() })
    await rig.background.settled()

    expect(rig.instances.reads).toBe(1)
    expect((await rig.sessionOf()).sandboxStatus).toBe(ESandboxStatus.Running)
  })

  it('keeps a webhook that lands during the agent37 read', async () => {
    const started = Date.now()
    const rig = await setup({
      status: ESandboxStatus.Waking,
      statusAgeMs: 25_000,
      deferred: true,
    })
    rig.instances.answer = { status: ESandboxStatus.Running }
    rig.service.refreshIfStale({ session: await rig.sessionOf() })
    await rig.instances.started()
    setSystemTime(new Date(started + 30_000))
    const webhookAt = new Date(started + 2_000).toISOString()
    await rig.plane.setSandboxStatus({
      sandboxInstanceId: INSTANCE,
      status: ESandboxStatus.Starting,
      at: webhookAt,
    })
    rig.instances.release()
    await rig.background.settled()

    const session = await rig.sessionOf()
    expect(session.sandboxStatus).toBe(ESandboxStatus.Starting)
    expect(session.sandboxStatusAt).toBe(webhookAt)
  })

  it('reads by session id for a stream that only knows the session', async () => {
    const rig = await setup({ status: ESandboxStatus.Waking, statusAgeMs: 25_000 })
    rig.instances.answer = { status: ESandboxStatus.Running }

    rig.service.refreshSessionIfStale({ sessionId: SESSION })
    await rig.background.settled()

    expect((await rig.sessionOf()).sandboxStatus).toBe(ESandboxStatus.Running)
  })
})
