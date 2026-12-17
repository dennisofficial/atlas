import {
  ESpawnRunKind,
  ESpawnTone,
  spawnRunsOf,
  spawnToneOf,
  type ShellCardItem,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'

import {
  ERowKind,
  type CardRow,
  type ShellRow,
  type SpawnGroupRow,
  type SpawnRow,
  type ThreadRow,
} from './row-types'
import { spawnRowOf } from './spawn-rows'

const SPAWN_GROUP_PREFIX = 'spawn-group:'

const isSpawnRow = (row: ThreadRow): row is SpawnRow => row.kind === ERowKind.Spawn

const isCardRow = (row: ThreadRow): row is CardRow =>
  row.kind === ERowKind.Spawn || row.kind === ERowKind.Shell

export const shellRowOf = (shell: ShellCardItem): ShellRow => ({
  kind: ERowKind.Shell,
  id: shell.id,
  command: shell.command,
  description: shell.description,
  tone: shell.tone,
  at: shell.at,
  endedAt: shell.endedAt,
})

export const spawnGroupKeyOf = (members: readonly CardRow[]): string => {
  const first = members[0]
  const anchor =
    first === undefined ? '' : first.kind === ERowKind.Spawn ? first.agentId || first.id : first.id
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

const memberRunning = (member: CardRow): boolean =>
  member.kind === ERowKind.Shell
    ? member.tone === 'running'
    : spawnToneOf(member.status) === ESpawnTone.Running

const memberFailed = (member: CardRow): boolean =>
  member.kind === ERowKind.Shell
    ? member.tone === 'failed'
    : spawnToneOf(member.status) === ESpawnTone.Failed

export const cardsIn = (rows: readonly ThreadRow[]): CardRow[] =>
  rows.filter((row): row is CardRow => isCardRow(row))

const groupRowOf = ({
  members,
  overrideOf,
}: {
  members: readonly CardRow[]
  overrideOf: (key: string) => boolean | undefined
}): SpawnGroupRow => {
  const key = spawnGroupKeyOf(members)
  const running = members.some(memberRunning)
  return {
    kind: ERowKind.SpawnGroup,
    id: key,
    members,
    running,
    failed: !running && members.some(memberFailed),
    open: overrideOf(key) ?? (running && members.length > 1),
  }
}

const NEVER_OVERRIDDEN = () => undefined

export const aggregateGroupRowOf = ({
  members,
  answerId,
}: {
  members: readonly CardRow[]
  answerId: string
}): SpawnGroupRow => {
  const group = groupRowOf({ members, overrideOf: NEVER_OVERRIDDEN })
  return { ...group, id: `${group.id}@${answerId}`, open: false }
}

const groupOfRow = (row: ThreadRow): string | undefined => {
  if (row.kind === ERowKind.Spawn) return row.group
  return row.kind === ERowKind.Shell ? row.id : undefined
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
    isSpawn: isCardRow,
    groupOf: groupOfRow,
  })
  return runs.flatMap((run) => {
    if (run.kind === ESpawnRunKind.Row) return [openedGroupRowOf({ row: run.row, overrideOf })]
    const members = run.rows.filter(isCardRow)
    return [groupRowOf({ members, overrideOf })]
  })
}

const openedGroupRowOf = ({
  row,
  overrideOf,
}: {
  row: ThreadRow
  overrideOf: (key: string) => boolean | undefined
}): ThreadRow => {
  if (row.kind !== ERowKind.SpawnGroup) return row
  return { ...row, open: overrideOf(row.id) ?? row.open }
}

export function dockRowsOf({
  docked,
  shells,
  overrideOf,
}: {
  docked: readonly SpawnItem[]
  shells: readonly ShellCardItem[]
  overrideOf: (key: string) => boolean | undefined
}): ThreadRow[] {
  const members: CardRow[] = [...docked.map(spawnRowOf), ...shells.map(shellRowOf)]
  if (members.length === 0) return []
  return [groupRowOf({ members, overrideOf })]
}

export { isSpawnRow }
