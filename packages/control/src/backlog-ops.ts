import {
  type BacklogActor,
  type BacklogBoard,
  type BacklogChange,
  type BacklogEntry,
  type BacklogItem,
  type BacklogPlace,
  type BacklogRefusal,
  type BacklogSeat,
  type BacklogStep,
  backlogEntryOf,
  claimBacklogItem,
  EBacklogActor,
  EBacklogChange,
  EBacklogEnd,
  EBacklogEntryKind,
  EBacklogState,
  type EClaimEnd,
  OPEN_BACKLOG_STATES,
  placeInBacklog,
  stepBacklogItem,
} from '@dltech/atlas-core'

import { EBacklogOrder } from './backlog-port'
import { BacklogInvalidError, BacklogItemNotFoundError, BacklogNotFoundError } from './errors'
import type { ControlTx } from './port'

export type BacklogScope = { userId: string; projectId: string }

export type BacklogDraft = {
  title: string
  routineId: string | null
  problem: string
  evidence: string
}

const EVERY_OPEN_ITEM = 10_000

const openItemsIn = (args: { tx: ControlTx; projectId: string }): Promise<BacklogItem[]> =>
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

const requireRoutineIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  routineId: string | null | undefined
}): Promise<void> => {
  const { tx, scope, routineId } = args
  if (routineId === null || routineId === undefined) return
  const routine = await tx.readRoutine(routineId)
  if (routine?.userId === scope.userId && routine.projectId === scope.projectId) return
  throw new BacklogInvalidError(`this project has no routine ${routineId}`)
}

const requireItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  number: number
}): Promise<BacklogItem> => {
  const { projectId } = args.scope
  const item = await args.tx.readBacklogItem({ projectId, number: args.number })
  if (item === undefined) throw new BacklogItemNotFoundError(args.number)
  return item
}

const placedIn = async (args: {
  tx: ControlTx
  projectId: string
  number: number
  place: BacklogPlace
}): Promise<{ position: number; respaced: readonly BacklogSeat[] }> => {
  const seats = await openItemsIn(args)
  const placed = placeInBacklog({ seats, number: args.number, place: args.place })
  if (placed === undefined) {
    throw new BacklogInvalidError('the place names an item that is not open in this backlog')
  }
  return placed
}

const placeTextOf = (place: BacklogPlace): string => {
  if (place === EBacklogEnd.Top) return 'to the top'
  if (place === EBacklogEnd.Bottom) return 'to the bottom'
  return 'before' in place ? `before #${place.before}` : `after #${place.after}`
}

export const addBacklogItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  draft: BacklogDraft
  place?: BacklogPlace | undefined
  by: BacklogActor
  at: string
}): Promise<BacklogItem> => {
  const { tx, scope, draft, by, at } = args
  const { projectId } = scope
  await requireRoutineIn({ tx, scope, routineId: draft.routineId })
  await tx.lockBacklog(projectId)
  const number = await tx.nextBacklogNumber(projectId)
  const place = args.place ?? EBacklogEnd.Bottom
  const { position, respaced } = await placedIn({ tx, projectId, number, place })
  const item: BacklogItem = {
    ...draft,
    projectId,
    number,
    position,
    state: EBacklogState.Found,
    reason: null,
    sessionId: null,
    claimedAt: null,
    area: [],
    pullRequest: null,
    decision: null,
    createdAt: at,
    updatedAt: at,
    closedAt: null,
  }
  await tx.writeBacklogSeats({ projectId, seats: respaced })
  await tx.insertBacklogItem(item)
  const entry = backlogEntryOf({ kind: EBacklogEntryKind.Added, by, at })
  await tx.insertBacklogEntries({ projectId, number, entries: [entry] })
  return item
}

const writeStepIn = async (args: {
  tx: ControlTx
  item: BacklogItem
  entries: readonly BacklogEntry[]
}): Promise<void> => {
  const { tx, item, entries } = args
  if (entries.length === 0) return
  await tx.writeBacklogItem(item)
  await tx.insertBacklogEntries({ projectId: item.projectId, number: item.number, entries })
}

const steppedThrough = (args: {
  item: BacklogItem
  changes: readonly BacklogChange[]
  by: BacklogActor
  at: string
}): BacklogStep => {
  let item = args.item
  const entries: BacklogEntry[] = []
  for (const change of args.changes) {
    const step = stepBacklogItem({ item, change, by: args.by, at: args.at })
    if (!step.ok) return step
    item = step.item
    entries.push(...step.entries)
  }
  return { ok: true, item, entries }
}

export type BacklogWrite =
  | { ok: true; item: BacklogItem }
  | { ok: false; item: BacklogItem; refusal: BacklogRefusal }

export const changeBacklogItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  number: number
  changes: readonly BacklogChange[]
  place?: BacklogPlace | undefined
  by: BacklogActor
  at: string
}): Promise<BacklogWrite> => {
  const { tx, scope, number, changes, place, by, at } = args
  const { projectId } = scope
  for (const change of changes) {
    if (change.type !== EBacklogChange.Edit) continue
    await requireRoutineIn({ tx, scope, routineId: change.fields.routineId })
  }
  await tx.lockBacklog(projectId)
  const held = await requireItemIn({ tx, scope, number })
  const step = steppedThrough({ item: held, changes, by, at })
  if (!step.ok) return { ok: false, item: held, refusal: step.refusal }
  if (place === undefined) {
    await writeStepIn({ tx, item: step.item, entries: step.entries })
    return { ok: true, item: step.item }
  }
  const { position, respaced } = await placedIn({ tx, projectId, number, place })
  const item = { ...step.item, position, updatedAt: at }
  const note = placeTextOf(place)
  const moved = backlogEntryOf({ kind: EBacklogEntryKind.Moved, by, note, at })
  await tx.writeBacklogSeats({ projectId, seats: respaced })
  await writeStepIn({ tx, item, entries: [...step.entries, moved] })
  return { ok: true, item }
}

const boardIn = async (args: {
  tx: ControlTx
  projectId: string
  number: number
}): Promise<BacklogBoard> => {
  const open = await openItemsIn(args)
  return {
    others: open.filter((item) => item.number !== args.number),
    limit: await args.tx.readBacklogLimit(args.projectId),
  }
}

const requireClaimantIn = async (args: {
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

export const claimBacklogItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  number: number
  sessionId: string
  area?: readonly string[] | undefined
  by: BacklogActor
  at: string
}): Promise<BacklogWrite> => {
  const { tx, scope, number, sessionId, area, by, at } = args
  await requireClaimantIn(args)
  await tx.lockBacklog(scope.projectId)
  const item = await requireItemIn({ tx, scope, number })
  const board = await boardIn({ tx, projectId: scope.projectId, number })
  const step = claimBacklogItem({ item, sessionId, area, board, by, at })
  if (!step.ok) return { ok: false, item, refusal: step.refusal }
  await writeStepIn({ tx, item: step.item, entries: step.entries })
  return { ok: true, item: step.item }
}

export const endBacklogClaimsIn = async (args: {
  tx: ControlTx
  sessionIds: readonly string[]
  cause: EClaimEnd
  at: string
}): Promise<void> => {
  const { tx, sessionIds, cause, at } = args
  const held = await tx.backlogItemsHeldBy(sessionIds)
  const projectIds = [...new Set(held.map((item) => item.projectId))].sort()
  for (const projectId of projectIds) await tx.lockBacklog(projectId)
  for (const { projectId, number } of held) {
    const item = await tx.readBacklogItem({ projectId, number })
    if (item === undefined || item.sessionId === null) continue
    if (!sessionIds.includes(item.sessionId)) continue
    const step = stepBacklogItem({
      item,
      change: { type: EBacklogChange.EndClaim, sessionId: item.sessionId, cause },
      by: { kind: EBacklogActor.Atlas },
      at,
    })
    if (step.ok) await writeStepIn({ tx, item: step.item, entries: step.entries })
  }
}
