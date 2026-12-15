import { expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import type { ControlTx } from '../src/port'
import { PostgresControlStore } from '../src/postgres'
import { lockPodRetireIn, POD_RETIRE_LOCK_NAMESPACE } from '../src/postgres'
import { createSessionParams, SESSION, THREAD } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const NOW = new Date('2026-11-03T12:00:00.000Z')

class GateAfterSessionLock extends PostgresControlStore {
  onSessionLocked: (() => Promise<void>) | undefined

  override transact<T>(work: (tx: ControlTx) => Promise<T>): Promise<T> {
    return super.transact((tx) =>
      work(
        new Proxy(tx, {
          get: (target, key, receiver) => {
            if (key !== 'lockSession') return Reflect.get(target, key, receiver)
            return async (sessionId: string) => {
              const row = await target.lockSession(sessionId)
              await this.onSessionLocked?.()
              return row
            }
          },
        }),
      ),
    )
  }
}

const fenceIsFree = (podSessionId: string): Promise<boolean> =>
  testDb().db.transaction(async (tx) => {
    const [row] = await tx.query(
      tx.raw
        .sql`SELECT pg_try_advisory_xact_lock(${POD_RETIRE_LOCK_NAMESPACE}::int, hashtext('pod-retire:' || ${podSessionId})::int) AS "free"`
        .returnsRow({ free: 'pg/bool@1' })
        .build(),
    )
    return row?.free ?? true
  })

const forgetPod = (podSessionId: string): Promise<void> =>
  testDb().db.transaction(async (tx) => {
    await tx.execute(tx.raw.sql`SET LOCAL lock_timeout = '3s'`.affectedCount().build())
    await lockPodRetireIn({ tx, podSessionId })
    await tx.orm.public.Session.where({ id: podSessionId }).updateAndCount({
      sandboxInstanceId: null,
    })
  })

const seedRetired = async (): Promise<void> => {
  const plane = new ControlPlane({ store: new PostgresControlStore(testDb().db) })
  await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
  await testDb()
    .db.orm.public.Session.where({ id: SESSION })
    .updateAndCount({
      archivedAt: new Date('2026-11-01T12:00:00.000Z'),
      sandboxInstanceId: 'inst-gone',
      sandboxStatus: 'deleted',
      sandboxStatusAt: NOW,
    })
}

it('postgres: a restore holds the pod retire fence before it locks the session row', async () => {
  await seedRetired()
  const gated = new GateAfterSessionLock(testDb().db)
  const restoring = new ControlPlane({ store: gated })
  const fenced = Promise.withResolvers<boolean>()
  gated.onSessionLocked = async () => fenced.resolve(await fenceIsFree(SESSION))

  await restoring.setSessionArchived({ sessionId: SESSION, archivedAt: null })

  expect(await fenced.promise).toBe(false)
})

it('postgres: a restore and a pod forget that overlap both complete', async () => {
  await seedRetired()
  const gated = new GateAfterSessionLock(testDb().db)
  const restoring = new ControlPlane({ store: gated })
  const locked = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  gated.onSessionLocked = async () => {
    locked.resolve()
    await release.promise
  }

  const restore = restoring.setSessionArchived({ sessionId: SESSION, archivedAt: null })
  await locked.promise
  const forgetting = forgetPod(SESSION)
  release.resolve()
  const results = await Promise.allSettled([restore, forgetting])
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason
  }

  const row = await testDb()
    .db.orm.public.Session.where({ id: SESSION })
    .select('archivedAt', 'sandboxInstanceId', 'sandboxStatus', 'contextRestorePendingAt')
    .first()
  expect(row).toMatchObject({
    archivedAt: null,
    sandboxInstanceId: null,
    sandboxStatus: null,
  })
  expect(row?.contextRestorePendingAt).not.toBeNull()
})
