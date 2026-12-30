import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { ESandboxCostProvider } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { ESandboxStatus } from '@dltech/atlas-protocol'
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'

import { BackgroundWork } from '../../../_core/ports/background-work'
import {
  Agent37InstanceStatus,
  type Agent37InstanceObservation,
} from '../../platform/sessions/agent37-instance-status'
import { Agent37StatusRefreshService } from '../../platform/sessions/agent37-status-refresh.service'
import { Agent37WebhookService } from './agent37-webhook.service'

const SESSION = 'ses_status_writers'
const USER = 'usr_status_writers'
const INSTANCE = 'ins_status_writers'
const OPENED_AT = '2026-12-30T10:00:00.000Z'
const CLOSED_AT = '2026-12-30T10:05:00.000Z'
const STORED_AT = '2026-12-30T10:10:00.000Z'
const REPORTED_AT = '2026-12-30T10:20:00.000Z'
const NEWER_THAN_REPORT = '2026-12-30T10:30:00.000Z'

const ASLEEP = [ESandboxStatus.Sleeping, ESandboxStatus.Stopped]
const NEITHER_ASLEEP_NOR_RUNNING = Object.values(ESandboxStatus).filter(
  (status) => status !== ESandboxStatus.Running && !ASLEEP.includes(status),
)

type Report = (args: {
  plane: ControlPlane
  observation: Agent37InstanceObservation
}) => Promise<void>

class AnsweringInstanceStatus extends Agent37InstanceStatus {
  constructor(private readonly observation: Agent37InstanceObservation) {
    super()
  }

  async read(): Promise<Agent37InstanceObservation> {
    setSystemTime(new Date(Date.parse(REPORTED_AT) + 5_000))
    return this.observation
  }
}

class AwaitedBackgroundWork extends BackgroundWork {
  private work: Promise<unknown> = Promise.resolve()

  keepAlive(work: Promise<unknown>): void {
    this.work = Promise.all([this.work, work])
  }

  settled(): Promise<unknown> {
    return this.work
  }
}

const reportByWebhook: Report = async ({ plane, observation }) => {
  await new Agent37WebhookService(plane).applyStatus({
    instanceId: INSTANCE,
    at: REPORTED_AT,
    ...observation,
  })
}

const reportByRefresh: Report = async ({ plane, observation }) => {
  const session = await plane.readSession({ sessionId: SESSION })
  if (session === undefined) throw new Error('the seeded session is gone')
  const background = new AwaitedBackgroundWork()
  setSystemTime(new Date(REPORTED_AT))
  new Agent37StatusRefreshService(
    plane,
    new AnsweringInstanceStatus(observation),
    background,
  ).wakeRequested({ session })
  await background.settled()
}

const planeWith = async (args: { storedAt: string; runEndedAt: string | null }) => {
  const plane = new ControlPlane({ store: new PostgresControlStore(db) })
  await db.orm.public.Session.create({
    id: SESSION,
    userId: USER,
    mainThreadId: `thr_${SESSION}`,
    nextInboxId: 1,
    createdAt: new Date(OPENED_AT),
    modelRef: 'anthropic/claude-haiku-4-5',
    modelEffort: 'medium',
    modelFast: false,
    credentialSource: 'platform',
    sandboxInstanceId: INSTANCE,
  })
  await db.orm.public.SandboxRun.create({
    id: 'run-status-writers',
    sessionId: SESSION,
    userId: USER,
    provider: ESandboxCostProvider.Agent37,
    sandboxInstanceId: INSTANCE,
    vcpus: 4,
    memoryGb: 8,
    diskGb: 32,
    startedAt: new Date(OPENED_AT),
    endedAt: args.runEndedAt === null ? null : new Date(args.runEndedAt),
  })
  await plane.setSandboxStatus({
    sandboxInstanceId: INSTANCE,
    status: 'stored',
    reason: 'stored reason',
    at: args.storedAt,
  })
  return plane
}

const storedStatusOf = async (plane: ControlPlane) => {
  const session = await plane.readSession({ sessionId: SESSION })
  return {
    status: session?.sandboxStatus,
    reason: session?.sandboxStatusReason,
    at: session?.sandboxStatusAt,
  }
}

const runSpans = async () =>
  (await db.orm.public.SandboxRun.where({ sessionId: SESSION }).all())
    .map((run) => ({
      from: run.startedAt.toISOString(),
      to: run.endedAt?.toISOString() ?? null,
      vcpus: run.vcpus,
    }))
    .sort((left, right) => left.from.localeCompare(right.from))

describe.each([
  ['the webhook', reportByWebhook],
  ['the refresh', reportByRefresh],
])('an agent37 status from %s', (_name, report) => {
  useTestDatabase()

  afterEach(() => setSystemTime())

  it.each(ASLEEP)('%s closes the open run at the report time', async (status) => {
    const plane = await planeWith({ storedAt: STORED_AT, runEndedAt: null })

    await report({ plane, observation: { status } })

    expect(await storedStatusOf(plane)).toEqual({ status, reason: null, at: REPORTED_AT })
    expect(await runSpans()).toEqual([{ from: OPENED_AT, to: REPORTED_AT, vcpus: 4 }])
  })

  it('running opens a run at the report time after a closed one', async () => {
    const plane = await planeWith({ storedAt: STORED_AT, runEndedAt: CLOSED_AT })

    await report({ plane, observation: { status: ESandboxStatus.Running } })

    expect(await runSpans()).toEqual([
      { from: OPENED_AT, to: CLOSED_AT, vcpus: 4 },
      { from: REPORTED_AT, to: null, vcpus: 4 },
    ])
  })

  it.each(NEITHER_ASLEEP_NOR_RUNNING)('%s leaves an open run open', async (status) => {
    const plane = await planeWith({ storedAt: STORED_AT, runEndedAt: null })

    await report({ plane, observation: { status } })

    expect((await storedStatusOf(plane)).status).toBe(status)
    expect(await runSpans()).toEqual([{ from: OPENED_AT, to: null, vcpus: 4 }])
  })

  it.each(NEITHER_ASLEEP_NOR_RUNNING)('%s leaves a closed run closed', async (status) => {
    const plane = await planeWith({ storedAt: STORED_AT, runEndedAt: CLOSED_AT })

    await report({ plane, observation: { status } })

    expect(await runSpans()).toEqual([{ from: OPENED_AT, to: CLOSED_AT, vcpus: 4 }])
  })

  it('stores the reason agent37 gave', async () => {
    const plane = await planeWith({ storedAt: STORED_AT, runEndedAt: null })

    await report({
      plane,
      observation: { status: ESandboxStatus.Failed, reason: 'boot timed out' },
    })

    expect(await storedStatusOf(plane)).toEqual({
      status: ESandboxStatus.Failed,
      reason: 'boot timed out',
      at: REPORTED_AT,
    })
  })

  it.each([
    [ESandboxStatus.Sleeping, null],
    [ESandboxStatus.Running, CLOSED_AT],
  ])('%s older than the stored status changes nothing', async (status, runEndedAt) => {
    const plane = await planeWith({ storedAt: NEWER_THAN_REPORT, runEndedAt })

    await report({ plane, observation: { status } })

    expect(await storedStatusOf(plane)).toEqual({
      status: 'stored',
      reason: 'stored reason',
      at: NEWER_THAN_REPORT,
    })
    expect(await runSpans()).toEqual([{ from: OPENED_AT, to: runEndedAt, vcpus: 4 }])
  })
})
