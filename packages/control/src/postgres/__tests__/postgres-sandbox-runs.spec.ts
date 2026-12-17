import { randomUUID } from 'node:crypto'

import { ESandboxCostProvider, ESandboxCostSource } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import { PostgresSandboxRunStore } from '../postgres-sandbox-runs'

const SESSION = 'ses_runs'
const USER = 'usr_runs'
const AT = Date.parse('2026-11-23T19:50:00.000Z')

const seedSession = async (): Promise<void> => {
  await db.orm.public.Session.create({
    id: SESSION,
    userId: USER,
    mainThreadId: `thr_${SESSION}`,
    nextInboxId: 1,
    createdAt: new Date(AT),
    modelRef: 'anthropic/claude-haiku-4-5',
    modelEffort: 'medium',
    modelFast: false,
    credentialSource: 'platform',
    sandboxInstanceId: 'ins_runs',
  })
}

const runParams = {
  sessionId: SESSION,
  provider: ESandboxCostProvider.Agent37,
  sandboxInstanceId: 'ins_runs',
  vcpus: 4,
  memoryGb: 8,
  diskGb: 32,
  at: AT,
}

const rowsOf = () => db.orm.public.SandboxRun.where({ sessionId: SESSION }).all()

describe('PostgresSandboxRunStore', () => {
  useTestDatabase()

  it('two concurrent opens make one row', async () => {
    await seedSession()
    const store = new PostgresSandboxRunStore(db)

    await Promise.all([
      store.insertRun({ ...runParams, id: randomUUID() }),
      store.insertRun({ ...runParams, id: randomUUID() }),
    ])

    const rows = await rowsOf()
    expect(rows).toHaveLength(1)
  })

  it('opens a run once the previous one closed', async () => {
    await seedSession()
    const store = new PostgresSandboxRunStore(db)

    await store.insertRun({ ...runParams, id: 'run-1' })
    const [open] = await rowsOf()
    if (open === undefined) throw new Error('expected an open run')
    await store.closeRun({
      id: open.id,
      endedAt: AT + 60_000,
      costUsd: 0,
      costSource: ESandboxCostSource.Estimate,
      activeCpuMs: null,
      awakeMs: 60_000,
    })
    await store.insertRun({ ...runParams, id: 'run-2', at: AT + 60_000 })

    const rows = await rowsOf()
    expect(rows).toHaveLength(2)
    expect(rows.filter((row) => row.endedAt === null)).toHaveLength(1)
  })

  it('reads the runs of many instances grouped and ordered by start', async () => {
    const store = new PostgresSandboxRunStore(db)
    const sessionOf = async (args: { id: string; sandboxInstanceId: string }) =>
      db.orm.public.Session.create({
        id: args.id,
        userId: USER,
        mainThreadId: `thr_${args.id}`,
        nextInboxId: 1,
        createdAt: new Date(AT),
        modelRef: 'anthropic/claude-haiku-4-5',
        modelEffort: 'medium',
        modelFast: false,
        credentialSource: 'platform',
        sandboxInstanceId: args.sandboxInstanceId,
      })

    await sessionOf({ id: 'ses_a1', sandboxInstanceId: 'ins_a' })
    await sessionOf({ id: 'ses_a2', sandboxInstanceId: 'ins_a' })
    await sessionOf({ id: 'ses_b', sandboxInstanceId: 'ins_b' })
    await sessionOf({ id: 'ses_c', sandboxInstanceId: 'ins_c' })

    await store.insertRun({
      ...runParams,
      id: 'run_a2',
      sessionId: 'ses_a2',
      sandboxInstanceId: 'ins_a',
      at: AT + 60_000,
    })
    await store.insertRun({
      ...runParams,
      id: 'run_a1',
      sessionId: 'ses_a1',
      sandboxInstanceId: 'ins_a',
      at: AT,
    })
    await store.insertRun({
      ...runParams,
      id: 'run_b',
      sessionId: 'ses_b',
      sandboxInstanceId: 'ins_b',
      at: AT,
    })
    await store.insertRun({
      ...runParams,
      id: 'run_c',
      sessionId: 'ses_c',
      sandboxInstanceId: 'ins_c',
      at: AT,
    })

    const grouped = await store.runsForInstances(['ins_a', 'ins_b'])

    expect([...grouped.keys()].sort()).toEqual(['ins_a', 'ins_b'])
    expect(grouped.get('ins_a')?.map((row) => row.id)).toEqual(['run_a1', 'run_a2'])
    expect(grouped.get('ins_b')?.map((row) => row.id)).toEqual(['run_b'])
    expect(grouped.has('ins_c')).toBe(false)
  })

  it('returns an empty map for no instances and skips instances without runs', async () => {
    const store = new PostgresSandboxRunStore(db)
    expect((await store.runsForInstances([])).size).toBe(0)
    expect((await store.runsForInstances(['ins_missing'])).size).toBe(0)
  })
})
