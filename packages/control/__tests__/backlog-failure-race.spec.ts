import { describe, expect, it } from 'bun:test'

import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { claimBacklogItemIn } from '../src/backlog-claim-ops'
import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { FAILED_TURN } from '../src/testing/conformance'
import { backlogHelpers, SCOPE, sessionActor } from '../src/testing/conformance/backlog-support'
import { T0 } from '../src/testing/conformance/support'

const LONGER_THAN_AN_APPEND_MS = 400

describe('a claim that is still in flight when its session fails', () => {
  const testDb = useTestDatabase()

  it('ends with the failure', async () => {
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
    const backlog = backlogHelpers(new ControlPlane({ store }))
    await backlog.add('first')
    const session = await backlog.openSession('a')
    const written = Promise.withResolvers<void>()
    const commit = Promise.withResolvers<void>()
    const claiming = store.transact(async (tx) => {
      await claimBacklogItemIn({
        tx,
        scope: SCOPE,
        number: 1,
        sessionId: 'a',
        by: sessionActor('a'),
        at: T0,
      })
      written.resolve()
      await commit.promise
    })
    await written.promise
    const failing = backlog.append({ ...session, bodies: FAILED_TURN })
    await Promise.race([failing, Bun.sleep(LONGER_THAN_AN_APPEND_MS)])
    commit.resolve()
    await Promise.all([claiming, failing])
    expect((await backlog.read(1)).item.sessionId).toBeNull()
  })
})
