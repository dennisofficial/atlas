import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { ESandboxCostProvider } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { ESandboxStatus } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { applySandboxStatus } from '../sandbox-status'

const SESSION = 'ses_apply_status'
const INSTANCE = 'ins_apply_status'
const OPENED_AT = '2026-12-30T10:00:00.000Z'
const SLEPT_AT = '2026-12-30T10:10:00.000Z'
const WOKE_AT = '2026-12-30T10:20:00.000Z'

const planeWithOpenRun = async (): Promise<ControlPlane> => {
  await db.orm.public.Session.create({
    id: SESSION,
    userId: 'usr_apply_status',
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
    id: 'run-apply-status',
    sessionId: SESSION,
    userId: 'usr_apply_status',
    provider: ESandboxCostProvider.Agent37,
    sandboxInstanceId: INSTANCE,
    vcpus: 4,
    memoryGb: 8,
    diskGb: 32,
    startedAt: new Date(OPENED_AT),
    endedAt: null,
  })
  return new ControlPlane({ store: new PostgresControlStore(db) })
}

const runSpans = async () =>
  (await db.orm.public.SandboxRun.where({ sessionId: SESSION }).all())
    .map((run) => [run.startedAt.toISOString(), run.endedAt?.toISOString() ?? null])
    .sort()

describe('applySandboxStatus', () => {
  useTestDatabase()

  it('closes the run when the pod sleeps and reopens one when it runs again', async () => {
    const plane = await planeWithOpenRun()
    const report = { plane, sandboxInstanceId: INSTANCE }

    expect(
      await applySandboxStatus({ ...report, status: ESandboxStatus.Sleeping, at: SLEPT_AT }),
    ).toBe(true)
    expect(await runSpans()).toEqual([[OPENED_AT, SLEPT_AT]])

    expect(
      await applySandboxStatus({ ...report, status: ESandboxStatus.Running, at: WOKE_AT }),
    ).toBe(true)
    expect(await runSpans()).toEqual([
      [OPENED_AT, SLEPT_AT],
      [WOKE_AT, null],
    ])
  })

  it('refuses a report older than the stored status and leaves the run alone', async () => {
    const plane = await planeWithOpenRun()
    const report = { plane, sandboxInstanceId: INSTANCE }
    await applySandboxStatus({ ...report, status: ESandboxStatus.Running, at: WOKE_AT })

    expect(
      await applySandboxStatus({ ...report, status: ESandboxStatus.Sleeping, at: SLEPT_AT }),
    ).toBe(false)

    expect(await runSpans()).toEqual([[OPENED_AT, null]])
  })
})
