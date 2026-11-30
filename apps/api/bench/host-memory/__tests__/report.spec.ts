import { describe, expect, it } from 'bun:test'

import { ELimit } from '../limits'
import { EBenchPlugins } from '../plugins'
import { renderTables } from '../report'
import type { RunResult } from '../run'
import { percentileOf, spreadOf } from '../stats'

const spread = spreadOf([1, 2, 3, 4, 100])

const result = (overrides: Partial<RunResult>): RunResult => ({
  scenario: 'E',
  limit: ELimit.Prod,
  source: 'synthetic-0',
  sessions: 1,
  turns: 2,
  hold: false,
  plugins: EBenchPlugins.Prod,
  eventsPerSession: 0,
  bytesPerSession: 0,
  seedMs: 0,
  baseline: undefined,
  peakRss: 0,
  peakHeapUsed: 0,
  settled: undefined,
  released: undefined,
  releasedHeld: undefined,
  lagMs: spread,
  pingMs: spread,
  pingsFailed: 0,
  turnMs: spread,
  latencies: [
    {
      sessionId: 's',
      turn: 1,
      postMs: 5,
      wakeMs: 6,
      consumedMs: 30,
      startedMs: 20,
      modelMs: 40,
      deltaMs: 90,
      endMs: 120,
    },
    {
      sessionId: 's',
      turn: 2,
      postMs: 4,
      wakeMs: 5,
      consumedMs: 12,
      startedMs: 9,
      modelMs: 20,
      deltaMs: 70,
      endMs: 90,
    },
  ],
  cgroup: undefined,
  hostExit: undefined,
  claims: [],
  takeovers: [],
  note: undefined,
  ...overrides,
})

describe('report', () => {
  it('computes percentiles from a sorted copy', () => {
    expect(percentileOf([5, 1, 3], 0.5)).toBe(3)
    expect(percentileOf([], 0.99)).toBe(0)
    expect(spread.max).toBe(100)
  })

  it('splits latency into cold claim and reclaim rows', () => {
    const text = renderTables([result({})])
    expect(text).toContain('| prod | cold-claim | synthetic-0 |')
    expect(text).toContain('| prod | released-reclaim | synthetic-0 |')
  })

  it('labels a held run as held-idle after its first turn', () => {
    expect(renderTables([result({ hold: true, scenario: 'B' })])).toContain('held-idle')
  })

  it('names the laps of each take-over and the gap to the model request', () => {
    const text = renderTables([
      result({
        takeovers: [
          { recordMs: 40, settleMs: 7, firstStepMs: 60 },
          { recordMs: 20, settleMs: 3, firstStepMs: 30 },
        ],
      }),
    ])

    expect(text).toContain('## Take-over laps')
    expect(text).toMatch(/\| prod \| cold-claim \| synthetic-0 \| prod \| 1 \|.* 40 \|.* 7 \|/)
    expect(text).toMatch(
      /\| prod \| released-reclaim \| synthetic-0 \| prod \| 1 \|.* 20 \|.* 3 \|/,
    )
  })

  it('names the laps inside the first step of each turn per case', () => {
    const text = renderTables([
      result({
        stepLaps: [
          { 'prepare.total': 90, 'prepare.read': 40 },
          { 'prepare.total': 30, 'prepare.read': 10 },
        ],
      }),
    ])

    expect(text).toContain('## Step laps')
    expect(text).toContain(
      '| lap | prod cold-claim synthetic-0 | prod released-reclaim synthetic-0 |',
    )
    expect(text).toContain('| prepare.read | 40 | 10 |')
  })
})
