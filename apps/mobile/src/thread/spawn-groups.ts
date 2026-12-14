import {
  ESpawnRunKind,
  ESpawnTone,
  spawnRunsOf,
  spawnToneOf,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'

import { ERowKind, type SpawnGroupRow, type SpawnRow, type ThreadRow } from './row-types'
import { spawnRowOf } from './spawn-rows'

const SPAWN_GROUP_PREFIX = 'spawn-group:'

export const spawnGroupKeyOf = (members: readonly SpawnRow[]): string => {
  const first = members[0]
  const anchor = first === undefined ? '' : first.agentId.length === 0 ? first.id : first.agentId
  return `${SPAWN_GROUP_PREFIX}${anchor}`
}

export const toggledOverrideOf = ({
  overrides,
  key,
  open,
}: {
  overrides: ReadonlyMap<string, boolean>
  key: string
  open: boolean
}): ReadonlyMap<string, boolean> => {
  const next = new Map(overrides)
  next.set(key, !open)
  return next
}

const isSpawnRow = (row: ThreadRow): row is SpawnRow => row.kind === ERowKind.Spawn

const groupRowOf = ({
  members,
  overrideOf,
}: {
  members: readonly SpawnRow[]
  overrideOf: (key: string) => boolean | undefined
}): SpawnGroupRow => {
  const key = spawnGroupKeyOf(members)
  const running = members.some((member) => spawnToneOf(member.status) === ESpawnTone.Running)
  return {
    kind: ERowKind.SpawnGroup,
    id: key,
    members,
    running,
    open: overrideOf(key) ?? running,
  }
}

export function groupedSpawnRowsOf({
  rows,
  overrideOf,
}: {
  rows: readonly ThreadRow[]
  overrideOf: (key: string) => boolean | undefined
}): ThreadRow[] {
  const runs = spawnRunsOf({
    rows,
    isSpawn: isSpawnRow,
    groupOf: (row) => (isSpawnRow(row) ? row.group : undefined),
  })
  return runs.flatMap((run) => {
    if (run.kind === ESpawnRunKind.Row) return [run.row]
    const members = run.rows.filter(isSpawnRow)
    return [groupRowOf({ members, overrideOf })]
  })
}

export function dockRowsOf({
  docked,
  overrideOf,
}: {
  docked: readonly SpawnItem[]
  overrideOf: (key: string) => boolean | undefined
}): ThreadRow[] {
  const members = docked.map(spawnRowOf)
  const first = members[0]
  if (first === undefined) return []
  if (members.length === 1) return [first]
  return [groupRowOf({ members, overrideOf })]
}
