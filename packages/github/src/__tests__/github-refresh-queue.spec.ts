import { db } from '@dltech/atlas-db'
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
  USER_COVERED_REPO,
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

describe('sweep rotates refused targets ahead of the ones it served', () => {
  useTestDatabase()

  it('serves every due target within ceil(M/N) sweeps when one lookup lane refuses the rest', async () => {
    await ensureUsers('usr_1')
    const M = 5
    const N = 2
    for (let index = 0; index < M; index += 1)
      await seedTarget(index, { nextDueAt: new Date(Date.now() - 60_000 + index) })

    const servedAt = new Map<number, number>()
    let callsThisSweep = 0
    let maxCallsPerSweep = 0
    let sweeps = 0
    const lookUp = async (target: { branch: string }) => {
      callsThisSweep += 1
      if (callsThisSweep > N) return { outcome: ETargetOutcome.BudgetRefused }
      const index = Number(target.branch.slice('dennis/head-'.length))
      if (!servedAt.has(index)) servedAt.set(index, sweeps + 1)
      return { outcome: ETargetOutcome.LookedUp }
    }

    const needed = Math.ceil(M / N)
    for (let sweep = 0; sweep < needed; sweep += 1) {
      callsThisSweep = 0
      await refreshQueueAt(
        new Date(Date.now() + sweep * 60_000),
        queueDeps({ lookUp, refresh: lookUpNothing }),
      )
      maxCallsPerSweep = Math.max(maxCallsPerSweep, callsThisSweep)
      sweeps += 1
    }

    expect(servedAt.size).toBe(M)
    expect(Math.max(...servedAt.values())).toBeLessThanOrEqual(needed)
    expect(maxCallsPerSweep).toBeLessThanOrEqual(N + 1)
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

describe('sweep reads a lapsed pull on the transport that covers its repo', () => {
  useTestDatabase()

  const seedLapsedPull = async (args: { repoFullName: string; prNumber: number }) => {
    await ensureUsers('usr_1')
    await seedTarget(0, {
      kind: 'pull-request',
      repoFullName: args.repoFullName,
      branch: '',
      prNumber: args.prNumber,
      liveUntil: new Date(Date.now() - 60_000),
      nextDueAt: new Date(Date.now() - 60_000),
    })
    await seedPrState({
      repoFullName: args.repoFullName,
      prNumber: args.prNumber,
      state: 'open',
      updatedAt: new Date(Date.now() - 2 * 60 * 1_000),
    })
  }

  const readsOf = async (repoFullName: string) => {
    const lookedUp: number[] = []
    const refreshed: number[] = []
    await seedLapsedPull({ repoFullName, prNumber: 41 })
    await sweep(
      queueDeps({
        lookUp: async (target) => {
          lookedUp.push(target.prNumber)
          return { outcome: ETargetOutcome.LookedUp }
        },
        refresh: async (args) => {
          refreshed.push(args.prNumber)
          return { outcome: ETargetOutcome.Polled }
        },
      }),
    )
    return { lookedUp, refreshed }
  }

  it('rests a lapsed pull under an app hook without reading it', async () => {
    expect(await readsOf(COVERED_REPO)).toEqual({ lookedUp: [], refreshed: [] })
  })

  it('rests a lapsed pull under a user hook without reading it', async () => {
    expect(await readsOf(USER_COVERED_REPO)).toEqual({ lookedUp: [], refreshed: [] })
  })

  it('reads a lapsed pull once more on a polled repo', async () => {
    expect(await readsOf(POLLED_REPO)).toEqual({ lookedUp: [41], refreshed: [] })
  })
})

const nextDueOfId = async (id: string): Promise<number> => {
  const row = await db.orm.public.GithubTrackingTarget.where({ id }).first()
  if (row === null || row === undefined) throw new Error(`target ${id} is gone`)
  return row.nextDueAt.getTime()
}

const seedPolledPull = async (args: { repoFullName: string; prNumber: number; state: string }) => {
  await ensureUsers('usr_1')
  const target = await seedTarget(0, {
    kind: 'pull-request',
    repoFullName: args.repoFullName,
    branch: '',
    prNumber: args.prNumber,
    liveUntil: new Date(Date.now() + 3_600_000),
  })
  await seedPrState({
    repoFullName: args.repoFullName,
    prNumber: args.prNumber,
    state: args.state,
    headBranch: 'dennis/topic',
    headRepoFullName: args.repoFullName,
    updatedAt: new Date(Date.now() - 2 * 60 * 1_000),
  })
  return target
}

describe('sweep cadence follows the subscription delivery uses', () => {
  useTestDatabase()

  const readsAll = () =>
    queueDeps({
      lookUp: async () => ({ outcome: ETargetOutcome.LookedUp }),
      refresh: async () => ({ outcome: ETargetOutcome.Polled }),
    })

  it('gives a branch-only subscriber the fast cadence', async () => {
    const target = await seedPolledPull({ repoFullName: POLLED_REPO, prNumber: 77, state: 'open' })
    await seedSubscription({
      userId: 'usr_1',
      repoFullName: POLLED_REPO,
      branch: 'dennis/topic',
      prNumber: null,
      pollBacked: true,
    })

    await sweep(readsAll())

    expect((await nextDueOfId(target.id)) - Date.now()).toBeLessThanOrEqual(60_000)
  })

  it('does not let a same-number subscription in another repo hide a real one', async () => {
    await seedSubscription({ userId: 'usr_1', repoFullName: 'compai/other', prNumber: 5 })
    const target = await seedPolledPull({ repoFullName: POLLED_REPO, prNumber: 5, state: 'open' })
    await seedSubscription({ userId: 'usr_1', repoFullName: POLLED_REPO, prNumber: 5 })

    await sweep(readsAll())

    expect((await nextDueOfId(target.id)) - Date.now()).toBeLessThanOrEqual(60_000)
  })

  it('does not let a same-number subscription in another repo count as one', async () => {
    await seedSubscription({ userId: 'usr_1', repoFullName: 'compai/other', prNumber: 6 })
    const target = await seedPolledPull({ repoFullName: POLLED_REPO, prNumber: 6, state: 'open' })

    await sweep(readsAll())

    expect((await nextDueOfId(target.id)) - Date.now()).toBeGreaterThan(120_000)
  })

  it('ignores an expired subscription', async () => {
    const target = await seedPolledPull({ repoFullName: POLLED_REPO, prNumber: 7, state: 'open' })
    await seedSubscription({
      userId: 'usr_1',
      repoFullName: POLLED_REPO,
      prNumber: 7,
      liveUntil: new Date(Date.now() - 60_000),
    })

    await sweep(readsAll())

    expect((await nextDueOfId(target.id)) - Date.now()).toBeGreaterThan(120_000)
  })
})

describe('sweep rests a closed pull on the slow cadence', () => {
  useTestDatabase()

  const readsAll = () =>
    queueDeps({
      lookUp: async () => ({ outcome: ETargetOutcome.LookedUp }),
      refresh: async () => ({ outcome: ETargetOutcome.Polled }),
    })

  it('keeps a subscribed closed pull polling slowly so a reopen is still seen', async () => {
    const target = await seedPolledPull({ repoFullName: POLLED_REPO, prNumber: 8, state: 'closed' })
    await seedSubscription({
      userId: 'usr_1',
      repoFullName: POLLED_REPO,
      prNumber: 8,
      liveUntil: new Date(Date.now() + 3_600_000),
    })

    await sweep(readsAll())

    expect((await nextDueOfId(target.id)) - Date.now()).toBeGreaterThan(120_000)
  })

  it('gives a subscribed open pull the fast cadence', async () => {
    const target = await seedPolledPull({ repoFullName: POLLED_REPO, prNumber: 9, state: 'open' })
    await seedSubscription({ userId: 'usr_1', repoFullName: POLLED_REPO, prNumber: 9 })

    await sweep(readsAll())

    expect((await nextDueOfId(target.id)) - Date.now()).toBeLessThanOrEqual(60_000)
  })
})

describe('sweep keys a refused lane by credential', () => {
  useTestDatabase()

  it('refuses only the credential that hit the wall', async () => {
    await ensureUsers('usr_1', 'usr_2')
    await seedTarget(0, { userId: 'usr_1', nextDueAt: new Date(Date.now() - 2_000) })
    await seedTarget(1, { userId: 'usr_2', nextDueAt: new Date(Date.now() - 1_000) })
    const served: string[] = []

    await sweep(
      queueDeps({
        lookUp: async (target) => {
          if (target.userId === 'usr_1') return { outcome: ETargetOutcome.BudgetRefused }
          served.push(target.userId)
          return { outcome: ETargetOutcome.LookedUp }
        },
        refresh: lookUpNothing,
      }),
    )

    expect(served).toEqual(['usr_2'])
  })
})
