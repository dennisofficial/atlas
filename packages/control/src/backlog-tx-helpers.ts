import {
  type BacklogEntry,
  type BacklogItem,
  type BacklogRefusal,
  OPEN_BACKLOG_STATES,
} from '@dltech/atlas-core'

import { EBacklogOrder } from './backlog-port'
import { BacklogInvalidError, BacklogItemNotFoundError, BacklogNotFoundError } from './errors'
import type { ControlTx } from './port'

export type BacklogScope = { userId: string; projectId: string }

export type BacklogWrite =
  | { ok: true; item: BacklogItem }
  | { ok: false; item: BacklogItem; refusal: BacklogRefusal }

const EVERY_OPEN_ITEM = 10_000

export const openItemsIn = (args: { tx: ControlTx; projectId: string }): Promise<BacklogItem[]> =>
  args.tx.listBacklogItems({
    projectId: args.projectId,
    states: OPEN_BACKLOG_STATES,
    order: EBacklogOrder.Rank,
    limit: EVERY_OPEN_ITEM,
  })

export const requireBacklogIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
}): Promise<void> => {
  const owner = await args.tx.readProjectOwner({ projectId: args.scope.projectId })
  if (owner !== args.scope.userId) throw new BacklogNotFoundError(args.scope.projectId)
}

export const requireItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  number: number
}): Promise<BacklogItem> => {
  const { projectId } = args.scope
  const item = await args.tx.readBacklogItem({ projectId, number: args.number })
  if (item === undefined) throw new BacklogItemNotFoundError(args.number)
  return item
}

export const lockClaimantIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  sessionId: string
}): Promise<void> => {
  const session = await args.tx.lockSession(args.sessionId)
  const owned = session?.userId === args.scope.userId && session.projectId === args.scope.projectId
  if (!owned) {
    throw new BacklogInvalidError(`session ${args.sessionId} does not belong to this project`)
  }
  if (session.archivedAt !== null || session.deletedAt !== null) {
    throw new BacklogInvalidError(`session ${args.sessionId} is archived`)
  }
}

export const writeStepIn = async (args: {
  tx: ControlTx
  before: BacklogItem
  item: BacklogItem
  entries: readonly BacklogEntry[]
}): Promise<void> => {
  const { tx, before, item, entries } = args
  if (item === before) return
  await tx.writeBacklogItem(item)
  await tx.insertBacklogEntries({ projectId: item.projectId, number: item.number, entries })
  await tx.announceBacklog(item.projectId)
}
