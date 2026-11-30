import type { RunResult } from './run'
import { spreadOf } from './stats'

const f1 = (value: number): string => (Math.round(value * 10) / 10).toString()

type Case = { head: string; laps: Map<string, number[]> }

const modeOf = (args: { row: RunResult; turn: number }): string => {
  if (args.turn === 1) return 'cold-claim'
  return args.row.hold ? 'held-idle' : 'released-reclaim'
}

const casesOf = (rows: RunResult[]): Case[] => {
  const cases = new Map<string, Case>()
  for (const row of rows) {
    if (row.sessions !== 1) continue
    ;(row.stepLaps ?? []).forEach((laps, index) => {
      const head = `${row.limit} ${modeOf({ row, turn: index + 1 })} ${row.source}`
      const found = cases.get(head) ?? { head, laps: new Map<string, number[]>() }
      cases.set(head, found)
      for (const [name, ms] of Object.entries(laps)) {
        found.laps.set(name, [...(found.laps.get(name) ?? []), ms])
      }
    })
  }
  return [...cases.values()]
}

const p50Of = (values: number[] | undefined): string =>
  values === undefined ? '-' : f1(spreadOf(values).p50)

export const stepLapsTable = (rows: RunResult[]): string => {
  const cases = casesOf(rows)
  if (cases.length === 0) return 'No step laps were recorded.'
  const names = [...new Set(cases.flatMap((entry) => [...entry.laps.keys()]))].sort()
  const header = ['lap', ...cases.map((entry) => entry.head)]
  const lines = names.map((name) => [name, ...cases.map((entry) => p50Of(entry.laps.get(name)))])
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...lines.map((line) => `| ${line.join(' | ')} |`),
  ].join('\n')
}
