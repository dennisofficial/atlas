import { describe, expect, it } from 'bun:test'
import type { Pool } from '../../pool'
import { seedUser, truncateAll, useTestDatabase } from '..'

const testDb = useTestDatabase()

const countOf = async (params: { pool: Pool; table: string }) => {
  const found = await params.pool.query<{ rows: number }>(
    `SELECT count(*)::int AS rows FROM ${params.table}`,
  )
  return found.rows[0]?.rows
}

const seedProject = ({ pool, id }: { pool: Pool; id: string }) =>
  pool.query(
    `INSERT INTO "Project" ("id", "name", "ownerUserId", "createdAt", "updatedAt")
     VALUES ($1, $1, 'user-1', now(), now())`,
    [id],
  )

describe('truncateAll', () => {
  it('empties a parent and the child whose foreign key restricts it', async () => {
    const { db, pool } = testDb()
    await seedUser({ db, id: 'user-1' })
    await pool.query(`CREATE TABLE "AuditParent" (id int PRIMARY KEY)`)
    await pool.query(`CREATE TABLE "ZAuditChild" (parent int REFERENCES "AuditParent" (id))`)
    try {
      await pool.query(`INSERT INTO "AuditParent" VALUES (1)`)
      await pool.query(`INSERT INTO "ZAuditChild" VALUES (1)`)

      await truncateAll()

      expect(await countOf({ pool, table: '"User"' })).toBe(0)
      expect(await countOf({ pool, table: '"AuditParent"' })).toBe(0)
      expect(await countOf({ pool, table: '"ZAuditChild"' })).toBe(0)
    } finally {
      await pool.query(`DROP TABLE "ZAuditChild", "AuditParent"`)
    }
  })

  it('leaves no dead rows behind, so the next test reads rows in the order it wrote them', async () => {
    const { db, pool } = testDb()
    await seedUser({ db, id: 'user-1' })
    for (const id of ['b', 'a', 'c']) await seedProject({ pool, id })

    await truncateAll()

    const size = await pool.query<{ bytes: number }>(
      `SELECT pg_relation_size('"Project"')::int AS bytes`,
    )
    expect(size.rows[0]?.bytes).toBe(0)
  })

  it('checks foreign keys again on the connection it used', async () => {
    const { db, pool } = testDb()
    await seedUser({ db, id: 'user-1' })

    await truncateAll()

    await expect(seedProject({ pool, id: 'orphan' })).rejects.toThrow(/foreign key/)
  })

  it('waits for a write still in flight and removes its row', async () => {
    const { pool } = testDb()
    const writer = await pool.connect()
    let emptied = false
    try {
      await writer.query('BEGIN')
      await writer.query(
        `INSERT INTO "User" ("id", "name", "email", "active", "createdAt", "updatedAt")
         VALUES ('late', 'late', 'late@test.local', true, now(), now())`,
      )
      const emptying = truncateAll().then(() => {
        emptied = true
      })
      await lockWaiter(pool)
      expect(emptied).toBe(false)
      await writer.query('COMMIT')
      await emptying
    } finally {
      writer.release()
    }
    expect(await countOf({ pool, table: '"User"' })).toBe(0)
  })
})

async function lockWaiter(pool: Pool): Promise<void> {
  const deadline = Date.now() + 5_000
  while (Date.now() < deadline) {
    const waiting = await pool.query(
      `SELECT 1 FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE 'LOCK TABLE%'`,
    )
    if (waiting.rows.length > 0) return
  }
  throw new Error('truncateAll never waited for the open transaction')
}
