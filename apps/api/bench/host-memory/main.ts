import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { ensureTestDatabase } from '@dltech/atlas-db/testing'
import { createPool } from '@dltech/atlas-db'

import { startRig } from '../../src/agent/testing/fault-rig'
import { parseArgs } from './cli'
import { specsOf, resultsPathOf } from './plan'
import { loadResults, renderTables } from './report'
import { runOnce, type RunSpec } from './run'

const FIRST_PORT = 47_100

const ensureLaneDatabase = async (): Promise<void> => {
  const lane = new URL(process.env.ATLAS_TEST_DATABASE_URL ?? '')
  const name = lane.pathname.slice(1)
  lane.pathname = '/postgres'
  const admin = createPool(lane.toString())
  const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])
  if (found.rows.length === 0) await admin.query(`CREATE DATABASE "${name}"`)
  await admin.end()
}

const withSnapshot = (args: { specs: RunSpec[]; dir: string | undefined }): RunSpec[] => {
  if (args.dir === undefined) return args.specs
  const target = args.specs.findLast(
    (spec) => spec.scenario === 'B' && spec.limit === 'none' && spec.source.kind === 'prod',
  )
  return args.specs.map((spec) =>
    spec === target ? { ...spec, snapshotPath: join(args.dir ?? '', 'worst.heapsnapshot') } : spec,
  )
}

export const runBench = async (argv: readonly string[]): Promise<void> => {
  const options = parseArgs(argv)
  mkdirSync(options.out, { recursive: true })
  const resultsPath = resultsPathOf(options.out)
  if (options.snapshotDir !== undefined) mkdirSync(options.snapshotDir, { recursive: true })
  await ensureLaneDatabase()
  await ensureTestDatabase()
  const databaseUrl = process.env.DATABASE_URL ?? ''
  const rig = await startRig({
    databaseUrl,
    redisUrl: process.env.ATLAS_TEST_REDIS_URL ?? 'redis://localhost:55442',
    hostFromSource: true,
  })
  const pool = createPool(databaseUrl)
  let index = 0
  let port = FIRST_PORT
  const env = { rig, pool, nextIndex: () => (index += 1), nextPort: () => (port += 1) }
  try {
    for (const spec of withSnapshot({ specs: specsOf(options), dir: options.snapshotDir })) {
      console.log(
        `run ${spec.scenario} ${spec.limit} sessions=${spec.sessions} ${JSON.stringify(spec.source)}`,
      )
      const result = await runOnce({ env, spec })
      appendFileSync(resultsPath, `${JSON.stringify(result)}\n`)
      console.log(
        `  rss ${Math.round((result.settled?.rss ?? 0) / 1048576)} MB, turn p50 ${Math.round(result.turnMs.p50)} ms, ${result.note ?? 'ok'}`,
      )
    }
  } finally {
    await rig.stop()
    await pool.end()
  }
  writeFileSync(join(options.out, 'tables.md'), renderTables(loadResults(resultsPath)))
}
