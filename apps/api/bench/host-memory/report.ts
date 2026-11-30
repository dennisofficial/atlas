import { readFileSync } from 'node:fs'

import type { RunResult } from './run'
import { mbOf, spreadOf } from './stats'
import { stepLapsTable } from './step-laps-report'
import { takeoverTable } from './takeover-report'

const f1 = (value: number): string => (Math.round(value * 10) / 10).toString()
const lag = (row: RunResult): string =>
  `${f1(row.lagMs.p50)}/${f1(row.lagMs.p99)}/${f1(row.lagMs.max)}`
const ping = (row: RunResult): string =>
  `${f1(row.pingMs.p50)}/${f1(row.pingMs.p99)}/${f1(row.pingMs.max)}${row.pingsFailed > 0 ? ` (${row.pingsFailed} failed)` : ''}`
const turn = (row: RunResult): string => `${f1(row.turnMs.p50)}/${f1(row.turnMs.max)}`

const table = (args: { header: string[]; rows: string[][] }): string =>
  [
    `| ${args.header.join(' | ')} |`,
    `| ${args.header.map(() => '---').join(' | ')} |`,
    ...args.rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n')

const growthMb = (row: RunResult): number =>
  row.settled === undefined || row.baseline === undefined
    ? 0
    : mbOf(row.settled.rss - row.baseline.rss)

const heapGrowthMb = (row: RunResult): number =>
  row.settled === undefined || row.baseline === undefined
    ? 0
    : mbOf(row.settled.heapUsed - row.baseline.heapUsed)

const memoryRow = (row: RunResult): string[] => {
  const grown = growthMb(row)
  const events = row.eventsPerSession * row.sessions
  return [
    row.limit,
    row.source,
    String(row.sessions),
    String(row.eventsPerSession),
    f1(mbOf(row.bytesPerSession)),
    f1(mbOf(row.baseline?.rss ?? 0)),
    f1(mbOf(row.settled?.rss ?? 0)),
    f1(mbOf(row.peakRss)),
    f1(mbOf(row.settled?.heapUsed ?? 0)),
    f1(grown),
    f1(grown / row.sessions),
    events > 1000 ? f1((grown / events) * 1000) : '-',
    f1(heapGrowthMb(row)),
    lag(row),
    ping(row),
    turn(row),
    row.cgroup === undefined
      ? '-'
      : `${f1(mbOf(row.cgroup.peakBytes))} / oom ${row.cgroup.oomKills} / thr ${Math.round(row.cgroup.throttledMs)}ms`,
    row.hostExit === undefined ? 'alive' : `exit ${row.hostExit}`,
    row.note ?? '',
  ]
}

const MEMORY_HEADER = [
  'limit',
  'source',
  'sessions',
  'events/session',
  'MB/session in DB',
  'RSS base MB',
  'RSS settled MB',
  'RSS peak MB',
  'heap used MB',
  'dRSS MB',
  'dRSS per session MB',
  'dRSS per 1k events MB',
  'dHeap MB',
  'lag p50/p99/max ms',
  'ping p50/p99/max ms',
  'turn p50/max ms',
  'cgroup peak / oom / throttled',
  'host',
  'note',
]

const memoryTable = (rows: RunResult[]): string =>
  table({ header: MEMORY_HEADER, rows: rows.map(memoryRow) })

const releaseTable = (rows: RunResult[]): string =>
  table({
    header: [
      'limit',
      'sessions',
      'RSS base MB',
      'RSS settled MB',
      'RSS after release MB',
      'heap settled MB',
      'heap after release MB',
      'sessions still held',
    ],
    rows: rows.map((row) => [
      row.limit,
      String(row.sessions),
      f1(mbOf(row.baseline?.rss ?? 0)),
      f1(mbOf(row.settled?.rss ?? 0)),
      f1(mbOf(row.released?.rss ?? 0)),
      f1(mbOf(row.settled?.heapUsed ?? 0)),
      f1(mbOf(row.released?.heapUsed ?? 0)),
      String(row.releasedHeld ?? '-'),
    ]),
  })

const HOPS = ['postMs', 'wakeMs', 'startedMs', 'consumedMs', 'modelMs', 'deltaMs', 'endMs'] as const

const modeOf = (args: { row: RunResult; turn: number }): string => {
  if (args.turn === 1) return 'cold-claim'
  return args.row.hold ? 'held-idle' : 'released-reclaim'
}

const latencyTable = (rows: RunResult[]): string => {
  const groups = new Map<string, { head: string[]; values: Record<string, number[]> }>()
  for (const row of rows) {
    for (const latency of row.latencies) {
      const mode = modeOf({ row, turn: latency.turn })
      const key = `${row.limit}|${mode}|${row.source}`
      const group = groups.get(key) ?? {
        head: [row.limit, mode, row.source, String(row.eventsPerSession)],
        values: {},
      }
      for (const hop of HOPS) {
        const value = latency[hop]
        if (value !== undefined) (group.values[hop] ??= []).push(value)
      }
      groups.set(key, group)
    }
  }
  const cell = (values: number[] | undefined): string => {
    if (values === undefined) return '-'
    const spread = spreadOf(values)
    return `${f1(spread.p50)}/${f1(spread.p95)}/${f1(spread.max)}`
  }
  return table({
    header: [
      'limit',
      'mode',
      'source',
      'events',
      'n',
      'post committed',
      'wake received',
      'turn started',
      'input appended as user-said',
      'model request',
      'first delta published',
      'turn ended',
    ],
    rows: [...groups.values()].map((group) => [
      ...group.head,
      String(group.values.endMs?.length ?? 0),
      ...HOPS.map((hop) => cell(group.values[hop])),
    ]),
  })
}

export const renderTables = (results: RunResult[]): string => {
  const of = (scenario: string): RunResult[] => results.filter((row) => row.scenario === scenario)
  const latencyRows = results.filter((row) => row.scenario === 'B' || row.scenario === 'E')
  return [
    '## Scenario A: N short sessions held idle',
    memoryTable(of('A')),
    '## Scenario B: one session, growing length',
    memoryTable(of('B')),
    '## Scenario C: N concurrent long sessions',
    memoryTable(of('C')),
    '## Scenario D: release after C',
    releaseTable(of('C')),
    '## Send-to-start latency (ms since send, p50/p95/max per hop)',
    latencyTable(latencyRows),
    '## Take-over laps (p50 ms; settle, commands, decide, seed are after the claim)',
    takeoverTable(latencyRows),
    '## Step laps: first step of each turn (p50 ms; prepare.*, rule.*, hooks, model request build)',
    stepLapsTable(latencyRows),
  ].join('\n\n')
}

export const loadResults = (path: string): RunResult[] =>
  readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as RunResult)
