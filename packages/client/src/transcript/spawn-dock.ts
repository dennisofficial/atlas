import { isTeammateType } from '@dltech/atlas-core'

import type { SpawnItem } from './spawns'

export const SPAWN_TILE_CAP = 5
export const SPAWN_LIST_CAP = 5

export type SpawnDock = { docked: SpawnItem[]; landedIds: ReadonlySet<string> }

const startTimeOf = (item: SpawnItem): number => {
  const time = Date.parse(item.at ?? '')
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time
}

export const spawnLanded = (item: SpawnItem): boolean =>
  item.endedAt !== undefined && item.queuedInboxId === undefined

export function spawnDockOf(args: { items: readonly SpawnItem[] }): SpawnDock {
  const docked: SpawnItem[] = []
  const landedIds = new Set<string>()
  for (const item of args.items) {
    if (isTeammateType(item.agentType)) continue
    if (spawnLanded(item)) landedIds.add(item.agentId)
    else docked.push(item)
  }
  docked.sort((left, right) => startTimeOf(left) - startTimeOf(right))
  return { docked, landedIds }
}

export function spawnCapOf<T>(args: {
  members: readonly T[]
  isRunning: (member: T) => boolean
  shown: number
}): { visible: T[]; hidden: number } {
  const running = args.members.filter((member) => args.isRunning(member))
  const settled = args.members.filter((member) => !args.isRunning(member))
  const visible = [...running, ...settled.slice(0, Math.max(0, args.shown))]
  return { visible, hidden: args.members.length - visible.length }
}
