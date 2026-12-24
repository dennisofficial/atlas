import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import {
  EGithubHttpCategory,
  githubCallCategory,
  type GithubHeadReads,
  type RestPullRequest,
} from '@dltech/atlas-github'
import { beforeEach, describe, expect, it, vi } from 'bun:test'
import { prStateRows } from '../../../../test/github-seed'
import {
  preparePollSweeper,
  REST_FIELDS,
  REST_PULL,
  seedSubscription,
  serviceWith,
} from './github-poll-sweeper.fixture'

const categoryNow = (): EGithubHttpCategory => githubCallCategory(EGithubHttpCategory.Authorization)

const headReadsOf = (args: {
  pulls: RestPullRequest[]
  categories: EGithubHttpCategory[]
}): GithubHeadReads =>
  ({
    parentOf: async () => {
      args.categories.push(categoryNow())
      return null
    },
    pullsByHead: async () => {
      args.categories.push(categoryNow())
      return args.pulls
    },
  }) as unknown as GithubHeadReads

describe('GithubPollSweeperService head reads', () => {
  useTestDatabase()

  beforeEach(preparePollSweeper)

  it('charges the head list as a lookup and the per-pull read as a refresh', async () => {
    const headCategories: EGithubHttpCategory[] = []
    const pullCategories: EGithubHttpCategory[] = []
    const { service } = serviceWith({
      tokens: { usr_1: 'ghu_1' },
      headReads: headReadsOf({ pulls: [REST_PULL], categories: headCategories }),
      readPullRequest: async () => {
        pullCategories.push(categoryNow())
        return REST_FIELDS
      },
    })
    await seedSubscription({ prNumber: null, branch: 'dennis/add-the-thing' })

    await service.handlePoll()

    expect(new Set(headCategories)).toEqual(new Set([EGithubHttpCategory.Lookup]))
    expect(pullCategories).toEqual([EGithubHttpCategory.Refresh])
  })

  it('records a merged pull from the head list without a full re-read', async () => {
    const readPullRequest = vi.fn(async () => REST_FIELDS)
    const merged: RestPullRequest = {
      ...REST_PULL,
      state: 'closed',
      merged_at: '2026-11-18T00:00:00Z',
    }
    const { service } = serviceWith({
      tokens: { usr_1: 'ghu_1' },
      headReads: headReadsOf({ pulls: [merged], categories: [] }),
      readPullRequest,
    })
    await seedSubscription({ prNumber: null, branch: 'dennis/add-the-thing' })

    await service.handlePoll()

    expect(readPullRequest).not.toHaveBeenCalled()
    expect((await prStateRows())[0]).toMatchObject({
      prNumber: REST_PULL.number,
      state: 'merged',
    })
    expect(
      await db.orm.public.GithubTrackingTarget.where({ prNumber: REST_PULL.number }).first(),
    ).toBeNull()
  })

  it.each<{ name: string; pull: Partial<RestPullRequest>; reads: number }>([
    { name: 'open', pull: {}, reads: 1 },
    { name: 'open draft', pull: { draft: true }, reads: 1 },
    { name: 'closed', pull: { state: 'closed' }, reads: 0 },
    { name: 'closed draft', pull: { state: 'closed', draft: true }, reads: 0 },
    {
      name: 'merged draft',
      pull: { state: 'closed', draft: true, merged_at: '2026-11-18T00:00:00Z' },
      reads: 0,
    },
  ])('gives a head pull that is $name $reads targets of its own', async ({ pull, reads }) => {
    const readPullRequest = vi.fn(async () => REST_FIELDS)
    const { service } = serviceWith({
      tokens: { usr_1: 'ghu_1' },
      headReads: headReadsOf({ pulls: [{ ...REST_PULL, ...pull }], categories: [] }),
      readPullRequest,
    })
    await seedSubscription({ prNumber: null, branch: 'dennis/add-the-thing' })

    await service.handlePoll()

    expect(readPullRequest).toHaveBeenCalledTimes(reads)
    expect(
      await db.orm.public.GithubTrackingTarget.where({ prNumber: REST_PULL.number }).all(),
    ).toHaveLength(reads)
  })

  it('leaves a pull that already has its own target to that target', async () => {
    await db.orm.public.GithubTrackingTarget.create({
      userId: 'usr_1',
      kind: 'pull-request',
      repoFullName: 'compai/app',
      branch: '',
      prNumber: REST_PULL.number,
      lookedUpAt: new Date(),
      liveUntil: new Date(Date.now() + 3_600_000),
      nextDueAt: new Date(Date.now() + 3_600_000),
    })
    const readPullRequest = vi.fn(async () => REST_FIELDS)
    const { service } = serviceWith({
      tokens: { usr_1: 'ghu_1' },
      headReads: headReadsOf({ pulls: [REST_PULL], categories: [] }),
      readPullRequest,
    })
    await seedSubscription({ prNumber: null, branch: 'dennis/add-the-thing' })

    await service.handlePoll()

    expect(readPullRequest).not.toHaveBeenCalled()
  })
})
