import {
  ESpawnRunKind,
  ESpawnTone,
  spawnRunsOf,
  spawnToneOf,
} from '@dltech/atlas-client/transcript'

import { ERowKind, type SpawnGroupRow, type SpawnRow, type ThreadRow } from './row-types'

const SPAWN_GROUP_PREFIX = 'spawn-group:'

export const spawnGroupKeyOf = (members: readonly SpawnRow[]): string => {
  const first = members[0]
  const anchor = first === undefined ? '' : first.agentId.length === 0 ? first.id : first.agentId
  return `${SPAWN_GROUP_PREFIX}${anchor}`
}

const isSpawnRow = (row: ThreadRow): row is SpawnRow => row.kind === ERowKind.Spawn

const groupRowOf = ({
  members,
  isOpen,
}: {
  members: readonly SpawnRow[]
  isOpen: (key: string) => boolean
}): SpawnGroupRow => {
  const key = spawnGroupKeyOf(members)
  const running = members.some((member) => spawnToneOf(member.status) === ESpawnTone.Running)
  return {
    kind: ERowKind.SpawnGroup,
    id: key,
    members,
    running,
    open: running || isOpen(key),
  }
}

export function groupedSpawnRowsOf({
  rows,
  isOpen,
}: {
  rows: readonly ThreadRow[]
  isOpen: (key: string) => boolean
}): ThreadRow[] {
  const runs = spawnRunsOf({ rows, isSpawn: isSpawnRow })
  return runs.flatMap((run) => {
    if (run.kind === ESpawnRunKind.Row) return [run.row]
    const members = run.rows.filter(isSpawnRow)
    return [groupRowOf({ members, isOpen })]
  })
}
