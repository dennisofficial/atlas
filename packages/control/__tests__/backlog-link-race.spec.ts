import { describe, expect, it } from 'bun:test'

import { EBacklogState } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { followPullRequestIn } from '../src/backlog-pull-request-ops'
import { ControlPlane } from '../src/control-plane'
import { controlTxOf, PostgresControlStore } from '../src/postgres'
import { backlogHelpers, SCOPE } from '../src/testing/conformance/backlog-support'
import { branches } from '../src/testing/conformance/conformance-views.fixture'
import { T0 } from '../src/testing/conformance/support'

const LONGER_THAN_AN_APPEND_MS = 400

describe('a branch and its pull request that arrive at the same time', () => {
  const testDb = useTestDatabase()

  it('still link the item', async () => {
    const { db } = testDb()
    await seedUser({ db, id: SCOPE.userId })
    await db.orm.public.Project.create({
      id: SCOPE.projectId,
      name: 'Atlas',
      ownerUserId: SCOPE.userId,
      createdById: SCOPE.userId,
      repo: null,
    })
    const store = new PostgresControlStore(db)
    const backlog = backlogHelpers(new ControlPlane({ store, clock: () => T0 }))
    await backlog.add('first')
    const session = await backlog.openSession('a')
    await backlog.claim(1, 'a')

    const followed = Promise.withResolvers<void>()
    const commit = Promise.withResolvers<void>()
    const opening = db.transaction(async (tx) => {
      await tx.orm.public.GithubPrState.create({
        repoFullName: 'acme/app',
        prNumber: 7,
        title: 'Fix it',
        url: 'https://github.com/acme/app/pull/7',
        state: 'open',
        headBranch: 'feat',
        headSha: 'b2',
        headRepoFullName: 'acme/app',
        checksRunning: 0,
        checksPassed: 0,
        checksFailed: 0,
        checksIgnored: 0,
        mergeable: null,
        updatedAt: new Date(T0),
      })
      await followPullRequestIn({
        tx: controlTxOf(tx),
        pullRequest: {
          repo: 'acme/app',
          number: 7,
          state: 'open',
          head: { headRepo: 'acme/app', branch: 'feat' },
        },
        previousState: null,
        at: T0,
      })
      followed.resolve()
      await commit.promise
    })
    await followed.promise
    const observing = backlog.append({ ...session, bodies: [branches] })
    await Promise.race([observing, Bun.sleep(LONGER_THAN_AN_APPEND_MS)])
    commit.resolve()
    await Promise.all([opening, observing])

    expect((await backlog.read(1)).item).toMatchObject({
      state: EBacklogState.InReview,
      pullRequest: { repo: 'acme/app', number: 7 },
    })
  })
})
