import { join } from 'node:path'

import type { BenchOptions } from './cli'
import type { ELimit } from './limits'
import type { RunSpec } from './run'
import type { SessionSource } from './sessions'

const synthetic = (events: number): SessionSource => ({ kind: 'synthetic', events, compact: true })

export const specsOf = (options: BenchOptions): RunSpec[] => {
  const specs: RunSpec[] = []
  const base = {
    turns: options.turns,
    hold: true,
    toolCalls: true,
    releaseAfter: false,
    snapshotPath: undefined,
    checkpoint: options.checkpoint,
    plugins: options.plugins,
  }
  const ortho = options.fixtures.find((fixture) => fixture.label.startsWith('ortho'))
  for (const limit of options.limits) {
    for (const scenario of options.scenarios) {
      if (scenario === 'A') {
        for (const sessions of options.aSessions) {
          specs.push({ ...base, scenario: 'A', limit, sessions, source: synthetic(0), turns: 1 })
        }
      }
      if (scenario === 'B') specs.push(...bSpecs({ options, limit, base }))
      if (scenario === 'C') {
        for (const sessions of options.cSessions) {
          const source: SessionSource =
            ortho === undefined
              ? synthetic(8_000)
              : { kind: 'prod', fixtureDir: ortho.dir, scope: 'main', label: ortho.label }
          specs.push({
            ...base,
            scenario: 'C',
            limit,
            sessions,
            source,
            turns: 2,
            releaseAfter: true,
          })
        }
      }
      if (scenario === 'E') specs.push(...eSpecs({ options, limit, base }))
    }
  }
  return specs
}

type Base = Omit<RunSpec, 'scenario' | 'limit' | 'sessions' | 'source'>

const bSpecs = (args: { options: BenchOptions; limit: ELimit; base: Base }): RunSpec[] => {
  const sources: SessionSource[] = [
    ...args.options.lengths.map(synthetic),
    ...args.options.fixtures.map(
      (fixture): SessionSource => ({
        kind: 'prod',
        fixtureDir: fixture.dir,
        scope: 'all',
        label: fixture.label,
      }),
    ),
  ]
  return sources.map((source) => ({
    ...args.base,
    scenario: 'B',
    limit: args.limit,
    sessions: 1,
    source,
  }))
}

const eSpecs = (args: { options: BenchOptions; limit: ELimit; base: Base }): RunSpec[] => {
  const ortho = args.options.fixtures.find((fixture) => fixture.label.startsWith('ortho'))
  const sources: SessionSource[] = [
    ...args.options.latencyLengths.map(synthetic),
    ...(ortho === undefined
      ? []
      : [
          {
            kind: 'prod',
            fixtureDir: ortho.dir,
            scope: 'all',
            label: ortho.label,
          } satisfies SessionSource,
        ]),
  ]
  return sources.map((source) => ({
    ...args.base,
    scenario: 'E',
    limit: args.limit,
    sessions: 1,
    source,
    turns: 6,
    hold: false,
    toolCalls: false,
  }))
}

export const resultsPathOf = (out: string): string => join(out, 'results.jsonl')
