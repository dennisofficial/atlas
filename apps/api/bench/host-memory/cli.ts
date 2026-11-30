import { existsSync } from 'node:fs'
import { join } from 'node:path'

import type { CheckpointSeed } from './checkpoints'
import { checkpointSeedOf } from './checkpoints'
import { ELimit } from './limits'
import { benchPluginsOf, EBenchPlugins } from './plugins'

export type ProdFixtureRef = { label: string; dir: string }

export type BenchOptions = {
  limits: ELimit[]
  scenarios: string[]
  lengths: number[]
  aSessions: number[]
  cSessions: number[]
  latencyLengths: number[]
  turns: number
  fixtures: ProdFixtureRef[]
  out: string
  snapshotDir: string | undefined
  reportOnly: boolean
  checkpoint: CheckpointSeed
  plugins: EBenchPlugins
}

const listOf = (value: string): string[] => value.split(',').filter((entry) => entry.length > 0)
const numbersOf = (value: string): number[] => listOf(value).map(Number)

const defaultFixtures = (): ProdFixtureRef[] => {
  const root = process.env.HOST_BENCH_PROD_DIR
  if (root === undefined) return []
  return ['ortho-rewrite', 'workflow-engine']
    .map((label) => ({ label, dir: join(root, label) }))
    .filter((fixture) => existsSync(join(fixture.dir, 'meta.json')))
}

const limitOf = (value: string): ELimit => {
  const found = Object.values(ELimit).find((limit) => limit === value)
  if (found === undefined) throw new Error(`unknown limit ${value}`)
  return found
}

export const parseArgs = (argv: readonly string[]): BenchOptions => {
  const valueOf = (flag: string): string | undefined =>
    argv.find((entry) => entry.startsWith(`${flag}=`))?.slice(flag.length + 1)
  const quick = argv.includes('--quick')
  const fixtures = valueOf('--prod')
  return {
    limits: listOf(valueOf('--limits') ?? 'none,prod,starved').map(limitOf),
    scenarios: listOf(valueOf('--scenarios') ?? 'B,E,A,C'),
    lengths: numbersOf(valueOf('--lengths') ?? (quick ? '0,2000' : '0,2000,8000,20000')),
    aSessions: numbersOf(valueOf('--a-sessions') ?? (quick ? '1,10' : '1,10,25,50,100')),
    cSessions: numbersOf(valueOf('--c-sessions') ?? (quick ? '2' : '5,10,25')),
    latencyLengths: numbersOf(valueOf('--latency-lengths') ?? '0,8000,20000'),
    turns: Number(valueOf('--turns') ?? 3),
    fixtures:
      fixtures === undefined
        ? defaultFixtures()
        : listOf(fixtures).map((entry) => {
            const [label, dir] = entry.split(':')
            return { label: label ?? 'prod', dir: dir ?? '' }
          }),
    out: valueOf('--out') ?? join(process.cwd(), 'bench-out', 'host-memory'),
    snapshotDir: valueOf('--snapshot-dir'),
    reportOnly: argv.includes('--report-only'),
    checkpoint: checkpointSeedOf(valueOf('--checkpoint') ?? 'none'),
    plugins: benchPluginsOf(valueOf('--plugins') ?? EBenchPlugins.Prod),
  }
}
