import {
  EEntryKind,
  EWorkStep,
  formatElapsed,
  workCallOf,
  workSummaryOf,
  type WorkStep,
} from '@dltech/atlas-client/transcript'

import { ERowKind, type WorkItem, type WorkRow } from './row-types'

export type Building = {
  items: WorkItem[]
  at: string | undefined
  startedAt: string | undefined
  endedAt: string | undefined
  durationMs: number | undefined
  running: boolean
}

export const stampOf = (value: string | undefined | null): number | undefined => {
  if (value === undefined || value === null) return undefined
  const stamp = Date.parse(value)
  return Number.isNaN(stamp) ? undefined : stamp
}

export const latestStamp = (values: ReadonlyArray<string | undefined | null>): string | undefined =>
  values.reduce<string | undefined>((latest, value) => {
    if (value === undefined || value === null) return latest
    if (latest === undefined) return value
    const current = stampOf(latest)
    const candidate = stampOf(value)
    if (current === undefined || candidate === undefined) return latest
    return candidate > current ? value : latest
  }, undefined)

const stepsIn = (item: WorkItem): WorkStep[] =>
  item.kind === EEntryKind.ModelThought
    ? [{ kind: EWorkStep.Thought, live: item.streaming }]
    : item.run.calls.map((call) => ({
        kind: EWorkStep.Call,
        call: workCallOf({ call, cwd: call.cwd ?? '' }),
      }))

export const stepsOf = (items: readonly WorkItem[]): WorkStep[] => items.flatMap(stepsIn)

export const elapsedOf = (args: {
  durationMs: number | undefined
  startedAt: string | undefined
  endedAt: string | undefined
  running: boolean
  now: number
}): string => {
  if (args.durationMs !== undefined) return formatElapsed(args.durationMs)
  const startedAt = stampOf(args.startedAt)
  if (startedAt === undefined) return ''
  const endedAt = args.running ? args.now : (stampOf(args.endedAt) ?? args.now)
  return formatElapsed(Math.max(0, endedAt - startedAt))
}

export const workRowOf = (args: { building: Building }): WorkRow => ({
  kind: ERowKind.Work,
  id: `work:${args.building.items[0]?.id ?? 'empty'}`,
  items: args.building.items,
  summary: workSummaryOf(stepsOf(args.building.items)),
  running: args.building.running,
  durationMs: args.building.durationMs,
  startedAt: args.building.startedAt,
  endedAt: args.building.endedAt,
})

export const startedAtOf = (row: WorkRow): number | undefined => stampOf(row.startedAt)
