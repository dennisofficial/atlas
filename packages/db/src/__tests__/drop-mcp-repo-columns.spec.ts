import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import pg from 'pg'
import { databaseUrl, laneUrl, quoteIdent } from '../testing/lane'
import { applyMigration, applyMigrations } from '../testing/migrations'

const MIGRATION = '20261129T0657_drop_mcp_repo_columns'
const DATABASE = `atlas_test_drop_mcp_repo_columns_${process.pid}`

const admin = () => new pg.Client({ connectionString: laneUrl().toString() })

describe('the McpServer repo column drop', () => {
  let client: pg.Client

  beforeAll(async () => {
    const lane = admin()
    await lane.connect()
    await lane.query(`DROP DATABASE IF EXISTS ${quoteIdent(DATABASE)} WITH (FORCE)`)
    await lane.query(`CREATE DATABASE ${quoteIdent(DATABASE)}`)
    await lane.end()
    client = new pg.Client({ connectionString: databaseUrl({ lane: laneUrl(), name: DATABASE }) })
    await client.connect()
    await applyMigrations(client, { stopBefore: MIGRATION })
    await client.query(
      `INSERT INTO "User" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ('u1', 'u', 'u@test.local', true, now(), now())`,
    )
    await client.query(
      `INSERT INTO "McpServer" (id, name, "sealedSpec", "userId", "updatedAt")
       VALUES ('cloud-1', 'docs', 'sealed', 'u1', now())`,
    )
    await applyMigration({ client, directory: MIGRATION })
  }, 180_000)

  afterAll(async () => {
    await client.end()
    const lane = admin()
    await lane.connect()
    await lane.query(`DROP DATABASE IF EXISTS ${quoteIdent(DATABASE)} WITH (FORCE)`)
    await lane.end()
  }, 60_000)

  it('keeps the rows', async () => {
    const rows = await client.query<{ id: string }>(`SELECT id FROM "McpServer" ORDER BY id`)

    expect(rows.rows).toEqual([{ id: 'cloud-1' }])
  })

  it('drops the repo columns and the source column', async () => {
    const found = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'McpServer'`,
    )
    const columns = found.rows.map((row) => row.column_name)

    expect(columns).not.toContain('repoUrl')
    expect(columns).not.toContain('lastSeenAt')
    expect(columns).not.toContain('source')
    expect(columns).toContain('sealedSpec')
  })

  it('keeps a name unique within one owner', async () => {
    const duplicate = client.query(
      `INSERT INTO "McpServer" (id, name, "sealedSpec", "userId", "updatedAt")
       VALUES ('cloud-2', 'docs', 'sealed', 'u1', now())`,
    )

    await expect(duplicate).rejects.toMatchObject({ constraint: 'McpServer_userId_name_key' })
  })

  it('refuses a row without a sealed spec', async () => {
    const empty = client.query(
      `INSERT INTO "McpServer" (id, name, "userId", "updatedAt") VALUES ('cloud-3', 'x', 'u1', now())`,
    )

    await expect(empty).rejects.toMatchObject({ code: '23502' })
  })
})
