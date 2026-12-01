import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import pg from 'pg'
import { databaseUrl, laneUrl, quoteIdent } from '../testing/lane'
import { applyMigration, applyMigrations } from '../testing/migrations'

const MIGRATION = '20261129T0644_mcp_unique_by_name'
const DATABASE = `atlas_test_mcp_unique_by_name_${process.pid}`

const admin = () => new pg.Client({ connectionString: laneUrl().toString() })

describe('the McpServer unique-by-name migration', () => {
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
      `INSERT INTO "McpServer" (id, name, source, "sealedSpec", "userId", "updatedAt")
       VALUES ('cloud-1', 'docs', 'cloud', 'sealed', 'u1', now())`,
    )
    await client.query(
      `INSERT INTO "McpServer" (id, name, source, "repoUrl", "lastSeenAt", "userId", "updatedAt")
       VALUES ('repo-1', 'docs', 'repo', 'https://mcp.example.com/mcp', now(), 'u1', now()),
              ('repo-2', 'swept', 'repo', 'https://mcp.example.com/mcp', now(), 'u1', now())`,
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

  it('deletes the repo rows and keeps the cloud rows', async () => {
    const rows = await client.query<{ id: string }>(`SELECT id FROM "McpServer" ORDER BY id`)

    expect(rows.rows).toEqual([{ id: 'cloud-1' }])
  })

  it('keeps the columns that servers still running the old code select', async () => {
    const columns = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'McpServer'`,
    )
    const names = columns.rows.map((row) => row.column_name)

    expect(names).toEqual(expect.arrayContaining(['source', 'repoUrl', 'lastSeenAt']))
  })

  it('defaults source to cloud for a row that does not name it', async () => {
    await client.query(
      `INSERT INTO "McpServer" (id, name, "sealedSpec", "userId", "updatedAt")
       VALUES ('cloud-2', 'tickets', 'sealed', 'u1', now())`,
    )
    const row = await client.query<{ source: string }>(
      `SELECT source FROM "McpServer" WHERE id = 'cloud-2'`,
    )

    expect(row.rows).toEqual([{ source: 'cloud' }])
  })

  it('keeps a name unique within one owner whatever its source', async () => {
    const repoTwin = client.query(
      `INSERT INTO "McpServer" (id, name, source, "repoUrl", "lastSeenAt", "userId", "updatedAt")
       VALUES ('repo-3', 'docs', 'repo', 'https://mcp.example.com/mcp', now(), 'u1', now())`,
    )

    await expect(repoTwin).rejects.toMatchObject({ constraint: 'McpServer_userId_name_key' })
  })

  it('still lets the old upsert target the owner, source and name', async () => {
    await client.query(
      `INSERT INTO "McpServer" (id, name, source, "sealedSpec", "userId", "updatedAt")
       VALUES ('cloud-4', 'docs', 'cloud', 'next', 'u1', now())
       ON CONFLICT ("userId", source, name) DO UPDATE SET "sealedSpec" = 'next'`,
    )
    const row = await client.query<{ sealedSpec: string }>(
      `SELECT "sealedSpec" FROM "McpServer" WHERE id = 'cloud-1'`,
    )

    expect(row.rows).toEqual([{ sealedSpec: 'next' }])
  })
})
