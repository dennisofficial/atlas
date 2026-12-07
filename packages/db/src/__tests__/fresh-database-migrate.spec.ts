import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { MIGRATIONS_DIRECTORY } from '../migration-graph'
import { databaseUrl, laneUrl, quoteIdent } from '../testing/lane'

const DB_PACKAGE = join(import.meta.dirname, '..', '..')
const NAME = `atlas_test_fresh_migrate_${process.pid}_${Date.now()}`
const CLI_TIMEOUT_MS = 180_000

type CliRun = { exitCode: number; output: string }

async function onLane(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: laneUrl().toString() })
  await client.connect()
  try {
    await client.query(sql)
  } finally {
    await client.end()
  }
}

async function prisma(args: string[]): Promise<CliRun> {
  const env: Record<string, string | undefined> = {
    ...process.env,
    DATABASE_URL: databaseUrl({ lane: laneUrl(), name: NAME }),
    DO_NOT_TRACK: '1',
  }
  delete env.DIRECT_URL
  delete env.BUN_TEST_INCREMENTAL
  const child = Bun.spawn(['bun', 'run', '--bun', 'prisma', ...args], {
    cwd: DB_PACKAGE,
    env,
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return { exitCode, output: `${stdout}${stderr}` }
}

async function markerInvariants(): Promise<string[]> {
  const client = new pg.Client({ connectionString: databaseUrl({ lane: laneUrl(), name: NAME }) })
  await client.connect()
  try {
    const marker = await client.query<{ invariants: string[] }>(
      "SELECT invariants FROM prisma_contract.marker WHERE space = 'app'",
    )
    return marker.rows.flatMap((row) => row.invariants).sort()
  } finally {
    await client.end()
  }
}

const refInvariants = (): string[] => {
  const ref = JSON.parse(readFileSync(join(MIGRATIONS_DIRECTORY, 'refs', 'db.json'), 'utf8')) as {
    invariants: string[]
  }
  return [...ref.invariants].sort()
}

describe('a fresh, empty database', () => {
  beforeAll(() => onLane(`CREATE DATABASE ${quoteIdent(NAME)}`), 60_000)
  afterAll(() => onLane(`DROP DATABASE IF EXISTS ${quoteIdent(NAME)} WITH (FORCE)`), 60_000)

  it(
    'migrates to the db ref the way a deploy does, and then verifies strictly',
    async () => {
      expect(await prisma(['db', 'migrate', '--to', 'db'])).toMatchObject({ exitCode: 0 })
      expect(await prisma(['db', 'verify', '--strict'])).toMatchObject({ exitCode: 0 })
      expect(await markerInvariants()).toEqual(refInvariants())
    },
    CLI_TIMEOUT_MS * 2,
  )
})
