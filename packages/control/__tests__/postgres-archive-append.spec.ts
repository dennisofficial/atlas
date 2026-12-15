import { expect, it } from 'bun:test'

import { INBOX_KIND_STOP } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import type { ControlTx } from '../src/port'
import { PostgresControlStore } from '../src/postgres'
import {
  createSessionParams,
  HOLDER_HOST,
  SESSION,
  THREAD,
} from '../src/testing/conformance/support'

const testDb = useTestDatabase()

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

const within = async <T>(ms: number, work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const bound = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`settled later than ${ms}ms`)), ms)
  })
  try {
    return await Promise.race([work, bound])
  } finally {
    clearTimeout(timer)
  }
}

it('postgres: archive shares the lease an in-flight append holds, so the pair completes and keeps the lease', async () => {
  const db = testDb().db
  const plane = new ControlPlane({ store: new PostgresControlStore(db) })
  await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })

  const gated = new GateAfterSessionLock(db)
  const archiver = new ControlPlane({ store: gated })
  const appender = new PostgresControlStore(db)

  let appendOpened!: () => void
  const appendIsOpen = new Promise<void>((resolve) => (appendOpened = resolve))
  let appendMayLockSession!: () => void
  const appendHoldsLease = new Promise<void>((resolve) => (appendMayLockSession = resolve))
  let archiveLockedSession!: () => void
  const archiveHoldsSession = new Promise<void>((resolve) => (archiveLockedSession = resolve))

  const appending = appender.transact(async (tx) => {
    const opening = await tx.openAppend(THREAD)
    appendOpened()
    await appendHoldsLease
    const session = await tx.lockSession(SESSION)
    return { appendable: opening !== undefined, archivedAt: session?.archivedAt ?? null }
  })
  await appendIsOpen

  gated.onSessionLocked = async () => archiveLockedSession()
  const archiving = within(
    20_000,
    archiver.setSessionArchived({ sessionId: SESSION, archivedAt: '2026-12-14T13:14:36.000Z' }),
  )
  await archiveHoldsSession
  appendMayLockSession()

  const archived = await within(20_000, archiving)
  const append = await within(20_000, appending)

  expect(archived).toEqual([])
  expect(append).toMatchObject({ appendable: true, archivedAt: '2026-12-14T13:14:36.000Z' })

  const after = await plane.readSession({ sessionId: SESSION })
  expect(after?.archivedAt).toBe('2026-12-14T13:14:36.000Z')

  const lease = await appender.transact((tx) => tx.readLease(SESSION))
  expect(lease).toMatchObject({ epoch, holderHostId: HOLDER_HOST })

  const entries = await appender.transact((tx) =>
    tx.recentInboxEntries({ sessionId: SESSION, limit: 10, forThread: null }),
  )
  expect(entries.filter((entry) => entry.kind === INBOX_KIND_STOP)).toHaveLength(1)
})
