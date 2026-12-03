import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import pg from 'pg'
import { databaseUrl, laneUrl, quoteIdent } from '../testing/lane'
import { applyMigration, applyMigrations } from '../testing/migrations'

const MIGRATION = '20261203T0304_artifact_name_unique'
const DATABASE = `atlas_test_artifact_name_${process.pid}`

const admin = () => new pg.Client({ connectionString: laneUrl().toString() })

describe('artifact name migration', () => {
  let client: pg.Client

  const insertArtifact = (args: {
    id: string
    userId: string
    name: string
    createdAt: string
  }): Promise<unknown> =>
    client.query(
      `INSERT INTO "Artifact" (id, "userId", subdomain, name, "currentVersion", "createdAt", "updatedAt")
       VALUES ($1, $2, $1 || '-sub', $3, 0, $4, $4)`,
      [args.id, args.userId, args.name, args.createdAt],
    )

  const namesOf = async (userId: string): Promise<string[]> =>
    (
      await client.query<{ name: string }>(
        `SELECT name FROM "Artifact" WHERE "userId" = $1 ORDER BY "createdAt"`,
        [userId],
      )
    ).rows.map((row) => row.name)

  beforeAll(async () => {
    const lane = admin()
    await lane.connect()
    await lane.query(`DROP DATABASE IF EXISTS ${quoteIdent(DATABASE)} WITH (FORCE)`)
    await lane.query(`CREATE DATABASE ${quoteIdent(DATABASE)}`)
    await lane.end()
    client = new pg.Client({ connectionString: databaseUrl({ lane: laneUrl(), name: DATABASE }) })
    await client.connect()
    await applyMigrations(client, { stopBefore: MIGRATION })
    for (const id of ['u', 'v']) {
      await client.query(
        `INSERT INTO "User" (id, name, email, "updatedAt") VALUES ($1, $1, $1 || '@t.local', now())`,
        [id],
      )
    }
    await insertArtifact({
      id: 'u-1',
      userId: 'u',
      name: 'My App',
      createdAt: '2026-12-01T00:00:00Z',
    })
    await insertArtifact({
      id: 'u-2',
      userId: 'u',
      name: 'my app!',
      createdAt: '2026-12-01T00:00:01Z',
    })
    await insertArtifact({ id: 'u-3', userId: 'u', name: '---', createdAt: '2026-12-01T00:00:02Z' })
    await insertArtifact({
      id: 'u-4',
      userId: 'u',
      name: 'Artifact',
      createdAt: '2026-12-01T00:00:03Z',
    })
    await insertArtifact({
      id: 'u-5',
      userId: 'u',
      name: `${'long-name-'.repeat(6)}tail`,
      createdAt: '2026-12-01T00:00:04Z',
    })
    await insertArtifact({
      id: 'u-6',
      userId: 'u',
      name: `${'a'.repeat(47)} b`,
      createdAt: '2026-12-01T00:00:06Z',
    })
    await insertArtifact({
      id: 'v-1',
      userId: 'v',
      name: 'My App',
      createdAt: '2026-12-01T00:00:05Z',
    })

    await applyMigration({ client, directory: MIGRATION })
  }, 180_000)

  afterAll(async () => {
    await client.end()
    const lane = admin()
    await lane.connect()
    await lane.query(`DROP DATABASE IF EXISTS ${quoteIdent(DATABASE)} WITH (FORCE)`)
    await lane.end()
  }, 60_000)

  it('rewrites every name into the slug pattern', async () => {
    const names = await namesOf('u')
    for (const name of names) expect(name).toMatch(/^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/)
    expect(names).toHaveLength(6)
  })

  it('suffixes a name that slugged into a taken one', async () => {
    const names = await namesOf('u')
    expect(names.slice(0, 2)).toEqual(['my-app', 'my-app-2'])
  })

  it('names an empty slug artifact and suffixes the collision it makes', async () => {
    const names = await namesOf('u')
    expect(names.slice(2, 4)).toEqual(['artifact', 'artifact-2'])
  })

  it('truncates a long name to 48 characters', async () => {
    const names = await namesOf('u')
    expect(names[4]).toHaveLength(48)
  })

  it('trims the dash a truncation leaves at the end', async () => {
    const names = await namesOf('u')
    expect(names[5]).toBe('a'.repeat(47))
  })

  it('dedupes inside one user only', async () => {
    expect(await namesOf('v')).toEqual(['my-app'])
  })

  it('rejects a second artifact with the same name for the same user', async () => {
    await expect(
      insertArtifact({
        id: 'u-7',
        userId: 'u',
        name: 'my-app',
        createdAt: '2026-12-02T00:00:00Z',
      }),
    ).rejects.toMatchObject({ code: '23505' })
  })
})
