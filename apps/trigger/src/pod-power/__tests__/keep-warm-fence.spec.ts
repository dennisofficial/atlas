import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import {
  createDb,
  createPool,
  type Db,
  type Pool,
  type TransactionTimeoutReport,
} from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import type { Agent37Client, Agent37Instance, KeepWarmTarget } from '@dltech/atlas-pods'
import { sleepUnderFence } from '../keep-warm-fence'

const testDatabase = useTestDatabase()

const DEADLINE_MS = 300
const SLEEP_MS = 800

const pauseFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const fakeClient = (args: { sleep: () => Promise<void> }) => {
  const calls = { sleep: 0 }
  const client = {
    get: async ({ id }: { id: string }) => ({ id, status: 'running' }) as Agent37Instance,
    sleep: async () => {
      calls.sleep += 1
      await args.sleep()
    },
  } as unknown as Agent37Client
  return { client, calls }
}

const targetOf = (args: { nextInboxId: number }): KeepWarmTarget => ({
  instanceId: 'inst-1',
  podSessionId: 'ses-1',
  sleptForMs: 0,
  fence: new Map([['ses-1', { epoch: null, nextInboxId: args.nextInboxId }]]),
})

describe('sleepUnderFence', () => {
  let pool: Pool
  let db: Db
  let reports: TransactionTimeoutReport[]
  const lines: string[] = []
  const log = (line: string) => lines.push(line)

  beforeAll(() => {
    pool = createPool(testDatabase().url, {
      transactionTimeoutMs: DEADLINE_MS,
      onTransactionTimeout: (report) => reports.push(report),
    })
    db = createDb(pool)
  })

  afterAll(async () => {
    await pool.end()
  })

  beforeEach(async () => {
    reports = []
    await seedUser({ db, id: 'user-a' })
    await db.orm.public.Session.create({
      id: 'ses-1',
      userId: 'user-a',
      mainThreadId: 'thr_ses-1',
      nextInboxId: 1,
      modelRef: 'anthropic/claude-haiku-4-5',
      modelEffort: 'medium',
      modelFast: false,
      credentialSource: 'platform',
      createdAt: new Date(),
    })
  })

  it('commits before a slow sleep outlives the transaction deadline', async () => {
    const { client, calls } = fakeClient({ sleep: () => pauseFor(SLEEP_MS) })

    const slept = await sleepUnderFence({
      db,
      client,
      target: targetOf({ nextInboxId: 1 }),
      log,
      fenceBudgetMs: 100,
    })

    expect(slept).toBe(true)
    expect(calls.sleep).toBe(1)
    expect(reports).toEqual([])
  })

  it('rolls back and surfaces a sleep that fails inside the budget', async () => {
    const refusal = new Error('agent37 refused the sleep')
    const { client } = fakeClient({ sleep: () => Promise.reject(refusal) })

    const failure = await sleepUnderFence({
      db,
      client,
      target: targetOf({ nextInboxId: 1 }),
      log,
      fenceBudgetMs: 100,
    }).catch((error: unknown) => error)

    expect(failure).toBe(refusal)
    expect(reports).toEqual([])
  })

  it('leaves the pod awake without calling sleep when the fence breaks', async () => {
    const { client, calls } = fakeClient({ sleep: () => pauseFor(0) })

    const slept = await sleepUnderFence({
      db,
      client,
      target: targetOf({ nextInboxId: 2 }),
      log,
      fenceBudgetMs: 100,
    })

    expect(slept).toBe(false)
    expect(calls.sleep).toBe(0)
  })
})
