import type { RunResult } from './run'
import { spreadOf } from './stats'

const LAPS = [
  'claimMs',
  'configMs',
  'recordMs',
  'settleMs',
  'commandsMs',
  'decideMs',
  'seedMs',
  'firstStepMs',
  'promptWaitMs',
] as const

const f1 = (value: number): string => (Math.round(value * 10) / 10).toString()

const p50Of = (values: number[]): string => (values.length === 0 ? '-' : f1(spreadOf(values).p50))

const numberOf = (entry: Record<string, unknown>, key: string): number | undefined => {
  const value = entry[key]
  return typeof value === 'number' ? value : undefined
}

const modeOf = (args: { row: RunResult; index: number }): string => {
  if (args.index === 0) return 'cold-claim'
  return args.row.hold ? 'held-idle' : 'released-reclaim'
}

const modeOfTurn = (args: { row: RunResult; turn: number }): string => {
  if (args.turn === 1) return 'cold-claim'
  return args.row.hold ? 'held-idle' : 'released-reclaim'
}

type Group = { head: string[]; laps: Record<string, number[]>; afterStart: number[] }

const groupOf = (args: { groups: Map<string, Group>; row: RunResult; mode: string }): Group => {
  const key = `${args.row.limit}|${args.mode}|${args.row.source}`
  const found = args.groups.get(key)
  if (found !== undefined) return found
  const created: Group = {
    head: [args.row.limit, args.mode, args.row.source, args.row.plugins ?? 'unrecorded'],
    laps: {},
    afterStart: [],
  }
  args.groups.set(key, created)
  return created
}

const groupsOf = (rows: RunResult[]): Group[] => {
  const groups = new Map<string, Group>()
  for (const row of rows) {
    ;(row.takeovers ?? []).forEach((entry, index) => {
      const group = groupOf({ groups, row, mode: modeOf({ row, index }) })
      for (const lap of LAPS) {
        const value = numberOf(entry, lap)
        if (value !== undefined) (group.laps[lap] ??= []).push(value)
      }
    })
    for (const latency of row.latencies) {
      if (latency.modelMs === undefined || latency.startedMs === undefined) continue
      const group = groupOf({ groups, row, mode: modeOfTurn({ row, turn: latency.turn }) })
      group.afterStart.push(Math.max(0, latency.modelMs - latency.startedMs))
    }
  }
  return [...groups.values()]
}

export const takeoverTable = (rows: RunResult[]): string => {
  const header = [
    'limit',
    'mode',
    'source',
    'plugins',
    'n',
    ...LAPS.map((lap) => lap.replace(/Ms$/, '')),
    'turn started to model request',
  ]
  const body = groupsOf(rows).map((group) => [
    ...group.head,
    String(group.laps.firstStepMs?.length ?? 0),
    ...LAPS.map((lap) => p50Of(group.laps[lap] ?? [])),
    p50Of(group.afterStart),
  ])
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...body.map((line) => `| ${line.join(' | ')} |`),
  ].join('\n')
}
