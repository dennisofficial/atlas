import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'
import { ETargetOutcome } from '@dltech/atlas-core'
import { GithubAppInstallationsService } from '../github-app-installations.service'
import { CLAIM_LEASE_MS, leaseNeedsRenewal } from '../github-due-scheduler'
import type { GithubHookLifecycleService } from '../github-hook-lifecycle.service'
import { refreshGithubQueue, type QueueDeps } from '../github-refresh-queue'
import { runInGithubSweep } from '../github-sweep-memo'
import {
  COVERED_REPO,
  POLLED_REPO,
  queueDeps,
  seedTarget,
  sweep,
} from '../github-refresh-queue.fixture'
import { ensureUsers, seedPrState, seedSubscription } from '../testing/github-seed'

const statementsOf = async (run: () => Promise<unknown>): Promise<string[]> => {
  const counter = countQueries()
  try {
    await run()
  } finally {
    counter.stop()
  }
  return counter.statements
}

const isRenewal = (sql: string): boolean => sql.includes('SET "leaseUntil" = $1 WHERE')
const isSettle = (sql: string): boolean => sql.includes('SET "attemptedAt" = $1')

const leaseRenewalsOf = async (run: () => Promise<unknown>): Promise<string[]> =>
  (await statementsOf(run)).filter(isRenewal)

const installationLookupsOf = async (run: () => Promise<unknown>): Promise<string[]> =>
  (await statementsOf(run)).filter((sql) => sql.includes('"public"."GithubAppInstallation"'))

const lookUpNothing = async () => ({ outcome: ETargetOutcome.LookedUp })

const refreshQueueAt = (now: Date, deps: QueueDeps) => refreshGithubQueue({ deps, now, limit: 200 })

describe('leaseNeedsRenewal', () => {
  const now = new Date('2026-12-10T12:00:00Z')

  it('holds a lease that has half its life left or more', () => {
    expect(leaseNeedsRenewal({ leaseUntil: new Date(now.getTime() + CLAIM_LEASE_MS), now })).toBe(
      false,
    )
    expect(
      leaseNeedsRenewal({ leaseUntil: new Date(now.getTime() + CLAIM_LEASE_MS / 2), now }),
    ).toBe(false)
  })

  it('asks for a renewal once less than half the lease remains', () => {
    expect(
      leaseNeedsRenewal({ leaseUntil: new Date(now.getTime() + CLAIM_LEASE_MS / 2 - 1), now }),
    ).toBe(true)
    expect(leaseNeedsRenewal({ leaseUntil: new Date(now.getTime() - 1), now })).toBe(true)
  })
})

describe('sweep renewals', () => {
  useTestDatabase()

  const seedTwo = async () => {
    await ensureUsers('usr_1')
    await seedTarget(0, { nextDueAt: new Date(Date.now() - 3_600_000) })
    await seedTarget(1, { nextDueAt: new Date(Date.now() - 3_600_000) })
  }

  it('writes no renewal for a batch it just claimed', async () => {
    await seedTwo()

    const statements = await statementsOf(() =>
      sweep(queueDeps({ lookUp: lookUpNothing, refresh: lookUpNothing })),
    )

    expect(statements.filter(isSettle)).toHaveLength(2)
    expect(statements.filter(isRenewal)).toHaveLength(0)
  })

  it('renews each target once its claimed lease is close to expiry', async () => {
    await seedTwo()
    const staleSweepNow = new Date(Date.now() - CLAIM_LEASE_MS / 2 - 1_000)

    const renewals = await leaseRenewalsOf(() =>
      refreshQueueAt(staleSweepNow, queueDeps({ lookUp: lookUpNothing, refresh: lookUpNothing })),
    )

    expect(renewals).toHaveLength(2)
  })
})

describe('sweep installation lookups', () => {
  useTestDatabase()

  it('reads the installation once for a covered repo across its targets', async () => {
    await ensureUsers('usr_1')
    await seedTarget(0, { repoFullName: COVERED_REPO, kind: 'head', lookedUpAt: new Date() })
    await seedTarget(1, { repoFullName: COVERED_REPO, kind: 'head', lookedUpAt: new Date() })
    await seedTarget(2, { repoFullName: COVERED_REPO, kind: 'head', lookedUpAt: new Date() })
    const installations = new GithubAppInstallationsService()
    const deps = queueDeps({ lookUp: lookUpNothing, refresh: lookUpNothing })
    deps.hooks = {
      ensureHook: async (args: { repoFullName: string }) =>
        (await installations.coversRepo({ repoFullName: args.repoFullName }))
          ? 'app-backed'
          : 'poll-backed',
    } as unknown as GithubHookLifecycleService

    const lookups = await installationLookupsOf(() => sweep(deps))

    expect(lookups).toHaveLength(1)
  })

  it('holds one installation answer per repo for the sweep, whatever the casing', async () => {
    const installations = new GithubAppInstallationsService()

    const lookups = await installationLookupsOf(() =>
      runInGithubSweep(async () => {
        await installations.installationForRepo({ repoFullName: 'CompAI/App' })
        await installations.installationForRepo({ repoFullName: 'compai/app' })
        return installations.installationForRepo({ repoFullName: 'compai/app' })
      }),
    )

    expect(lookups).toHaveLength(1)
  })

  it('reads the installation afresh outside a sweep', async () => {
    const installations = new GithubAppInstallationsService()

    const lookups = await installationLookupsOf(async () => {
      await installations.installationForRepo({ repoFullName: 'compai/app' })
      await installations.installationForRepo({ repoFullName: 'compai/app' })
    })

    expect(lookups).toHaveLength(2)
  })
})

describe('sweep reads a pull on a repo nothing covers', () => {
  useTestDatabase()

  const seedPull = async (args: {
    repoFullName: string
    pollBacked: boolean
    prNumber: number
  }) => {
    await ensureUsers('usr_1')
    await seedTarget(0, {
      kind: 'pull-request',
      repoFullName: args.repoFullName,
      branch: '',
      prNumber: args.prNumber,
      liveUntil: new Date(Date.now() + 3_600_000),
    })
    await seedSubscription({
      userId: 'usr_1',
      repoFullName: args.repoFullName,
      branch: `#${args.prNumber}`,
      prNumber: args.prNumber,
      pollBacked: args.pollBacked,
    })
    await seedPrState({
      repoFullName: args.repoFullName,
      prNumber: args.prNumber,
      state: 'open',
      updatedAt: new Date(Date.now() - 2 * 60 * 1_000),
    })
  }

  it('polls a subscription the row calls webhook-backed when no installation or hook covers the repo', async () => {
    await seedPull({ repoFullName: POLLED_REPO, pollBacked: false, prNumber: 31 })
    const refreshed: number[] = []

    await sweep(
      queueDeps({
        lookUp: lookUpNothing,
        refresh: async (args) => {
          refreshed.push(args.prNumber)
          return { outcome: ETargetOutcome.Polled }
        },
      }),
    )

    expect(refreshed).toEqual([31])
  })

  it('rests a subscription on a repo the app covers instead of polling it', async () => {
    await seedPull({ repoFullName: COVERED_REPO, pollBacked: false, prNumber: 32 })
    const refreshed: number[] = []

    await sweep(
      queueDeps({
        lookUp: lookUpNothing,
        refresh: async (args) => {
          refreshed.push(args.prNumber)
          return { outcome: ETargetOutcome.Polled }
        },
      }),
    )

    expect(refreshed).toEqual([])
  })
})
