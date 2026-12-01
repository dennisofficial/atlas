import { db } from '@dltech/atlas-db'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'
import { ETargetOutcome } from '@dltech/atlas-core'
import { GithubFillTokens } from './github-fill-token'
import type { GithubInstallationTokens } from './github-installation-tokens'
import { runInGithubSweep } from './github-sweep-memo'
import {
  queueDeps,
  seedPolledSubscription,
  seedTarget,
  sweep,
} from './github-refresh-queue.fixture'
import type { GithubService } from './github.service'
import { ensureUsers, seedPrState, seedSubscription } from './testing/github-seed'

const appTokensOf = (
  calls: string[],
  token: (repoFullName: string) => Promise<string | undefined>,
) =>
  ({
    tokenForRepo: (args: { repoFullName: string }) => {
      calls.push(args.repoFullName)
      return token(args.repoFullName)
    },
    tokenForInstallation: async () => undefined,
  }) as unknown as Pick<GithubInstallationTokens, 'tokenForRepo' | 'tokenForInstallation'>

const fillTokensWith = (calls: string[]): GithubFillTokens =>
  new GithubFillTokens({
    github: { findToken: async () => 'gho_user' } as unknown as Pick<GithubService, 'findToken'>,
    appTokens: appTokensOf(calls, async () => 'ghs_app'),
  })

const readsOf = async (args: { table: string; run: () => Promise<unknown> }): Promise<number> => {
  const counter = countQueries()
  try {
    await args.run()
  } finally {
    counter.stop()
  }
  return counter.statements.filter((sql) => sql.includes(`"public"."${args.table}"`)).length
}

describe('sweep-scoped lookups', () => {
  it('resolves one repo fill token per sweep, whatever the repo casing', async () => {
    const calls: string[] = []
    const fillTokens = fillTokensWith(calls)

    const found = await runInGithubSweep(async () => [
      await fillTokens.find({ repoFullName: 'CompAI/App', installationId: undefined }),
      await fillTokens.find({ repoFullName: 'compai/app', installationId: undefined }),
    ])

    expect(found).toEqual(['ghs_app', 'ghs_app'])
    expect(calls).toHaveLength(1)
  })

  it('holds one fill token per repo and installation within a sweep', async () => {
    const calls: string[] = []
    const fillTokens = fillTokensWith(calls)

    await runInGithubSweep(async () => {
      await fillTokens.find({ repoFullName: 'compai/app', installationId: undefined })
      await fillTokens.find({ repoFullName: 'compai/other', installationId: undefined })
      await fillTokens.find({ repoFullName: 'compai/app', installationId: undefined })
    })

    expect(calls).toHaveLength(2)
  })

  it('forgets every fill token at the end of the sweep', async () => {
    const calls: string[] = []
    const fillTokens = fillTokensWith(calls)
    const find = () => fillTokens.find({ repoFullName: 'compai/app', installationId: undefined })

    await runInGithubSweep(find)
    await runInGithubSweep(find)

    expect(calls).toHaveLength(2)
  })

  it('holds nothing outside a sweep', async () => {
    const calls: string[] = []
    const fillTokens = fillTokensWith(calls)

    await fillTokens.find({ repoFullName: 'compai/app', installationId: undefined })
    await fillTokens.find({ repoFullName: 'compai/app', installationId: undefined })

    expect(calls).toHaveLength(2)
  })

  it('retries a lookup that failed instead of holding the failure for the sweep', async () => {
    const calls: string[] = []
    const fillTokens = new GithubFillTokens({
      github: { findToken: async () => 'gho_user' } as unknown as Pick<GithubService, 'findToken'>,
      appTokens: appTokensOf(calls, async () => {
        if (calls.length === 1) throw new Error('github app is unreachable')
        return 'ghs_app'
      }),
    })

    const found = await runInGithubSweep(async () => {
      const failed = await fillTokens
        .find({ repoFullName: 'compai/app', installationId: undefined })
        .catch(() => 'failed')
      const retried = await fillTokens.find({
        repoFullName: 'compai/app',
        installationId: undefined,
      })
      return [failed, retried]
    })

    expect(found).toEqual(['failed', 'ghs_app'])
    expect(calls).toHaveLength(2)
  })
})

describe('sweep-scoped database reads', () => {
  useTestDatabase()

  it('reads the live subscription set once for both the seeding and the hook release', async () => {
    await ensureUsers('usr_1')
    await seedPolledSubscription(0)
    await seedTarget(0)
    const deps = queueDeps({
      lookUp: async () => ({ outcome: ETargetOutcome.LookedUp }),
      refresh: async () => ({ outcome: ETargetOutcome.Polled }),
    })

    const reads = await readsOf({ table: 'GithubSubscription', run: () => sweep(deps) })

    expect(reads).toBe(1)
  })

  it('reads a PR target state once before the apply and once after it', async () => {
    const repoFullName = 'compai/app'
    await ensureUsers('usr_1')
    await seedSubscription({ repoFullName, prNumber: 42 })
    const liveUntil = new Date(Date.now() + 3_600_000)
    await db.orm.public.GithubSubscription.where({ repoFullName, prNumber: 42 }).update({
      liveUntil,
    })
    await seedPrState({ repoFullName, prNumber: 42, updatedAt: new Date(Date.now() - 3_600_000) })
    await db.orm.public.GithubTrackingTarget.create({
      userId: 'usr_1',
      kind: 'pull-request',
      repoFullName,
      branch: '',
      prNumber: 42,
      lookedUpAt: new Date(),
      nextDueAt: new Date(Date.now() - 60_000),
      liveUntil,
    })
    const deps = queueDeps({
      lookUp: async () => ({ outcome: ETargetOutcome.LookedUp }),
      refresh: async () => ({ outcome: ETargetOutcome.Polled }),
    })

    const reads = await readsOf({ table: 'GithubPrState', run: () => sweep(deps) })

    expect(reads).toBe(2)
  })
})
