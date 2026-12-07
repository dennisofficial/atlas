import { describe, expect, it } from 'bun:test'
import pg from 'pg'

import { AdvisoryLockTimeoutError, lockAdvisoryXact } from '../advisory-lock'
import { useTestDatabase } from '../testing'

const getDb = useTestDatabase()
const KEY = 'test:advisory-lock'

describe('lockAdvisoryXact', () => {
  it('times out against a held lock, then takes it once the holder lets go', async () => {
    const { url, db } = getDb()
    const holder = new pg.Client({ connectionString: url })
    await holder.connect()
    try {
      await holder.query('BEGIN')
      await holder.query(`SELECT pg_advisory_xact_lock(hashtextextended('${KEY}', 0))`)

      let sleeps = 0
      await expect(
        db.transaction((tx) =>
          lockAdvisoryXact({
            tx,
            key: KEY,
            waitMs: 400,
            attempts: 2,
            sleep: async () => {
              sleeps += 1
            },
          }),
        ),
      ).rejects.toBeInstanceOf(AdvisoryLockTimeoutError)
      expect(sleeps).toBe(1)

      await holder.query('ROLLBACK')
      await db.transaction((tx) => lockAdvisoryXact({ tx, key: KEY, waitMs: 400 }))
    } finally {
      await holder.query('ROLLBACK').catch(() => undefined)
      await holder.end()
    }
  }, 30_000)

  it('rejects an out-of-range wait before touching the database', async () => {
    const { db } = getDb()
    await expect(
      db.transaction((tx) => lockAdvisoryXact({ tx, key: KEY, waitMs: 0 })),
    ).rejects.toBeInstanceOf(RangeError)
  })

  it('rejects a wait budget that would outlast the transaction deadline', async () => {
    const { db } = getDb()
    await expect(
      db.transaction((tx) => lockAdvisoryXact({ tx, key: KEY, waitMs: 25_000, attempts: 4 })),
    ).rejects.toBeInstanceOf(RangeError)
  })

  it('restores the previous lock_timeout once it holds the lock', async () => {
    const { db } = getDb()
    const setting = await db.transaction(async (tx) => {
      await tx.execute(tx.raw.sql`SET LOCAL lock_timeout = '7s'`.affectedCount().build())
      await lockAdvisoryXact({ tx, key: KEY, waitMs: 400 })
      return tx.query(
        tx.raw.sql`SELECT current_setting('lock_timeout') AS value`
          .returnsRow({ value: 'pg/text@1' })
          .build(),
      )
    })
    expect(setting[0]?.value).toBe('7s')
  })

  it('lets the transaction keep working after a failed first attempt', async () => {
    const { url, db } = getDb()
    const holder = new pg.Client({ connectionString: url })
    await holder.connect()
    try {
      await holder.query('BEGIN')
      await holder.query(`SELECT pg_advisory_xact_lock(hashtextextended('${KEY}', 0))`)
      setTimeout(() => void holder.query('ROLLBACK'), 500)
      const rows = await db.transaction(async (tx) => {
        await lockAdvisoryXact({ tx, key: KEY, waitMs: 300, attempts: 4 })
        return tx.query(tx.raw.sql`SELECT 1 AS one`.returnsRow({ one: 'pg/int4@1' }).build())
      })
      expect(rows[0]?.one).toBe(1)
    } finally {
      await holder.query('ROLLBACK').catch(() => undefined)
      await holder.end()
    }
  }, 30_000)
})
