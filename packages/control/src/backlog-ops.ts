import {
  type BacklogActor,
  type BacklogChange,
  type BacklogEntry,
  type BacklogItem,
  type BacklogPlace,
  type BacklogSeat,
  type BacklogStep,
  backlogEntryOf,
  EBacklogActor,
  EBacklogChange,
  EBacklogEnd,
  EBacklogEntryKind,
  EBacklogState,
  placeInBacklog,
  stepBacklogItem,
} from '@dltech/atlas-core'

import { pullRequestLinkIn } from './backlog-pull-request-ops'
import {
  type BacklogScope,
  type BacklogWrite,
  lockClaimantIn,
  openItemsIn,
  requireItemIn,
  writeStepIn,
} from './backlog-tx-helpers'
import { BacklogInvalidError } from './errors'
import type { ControlTx, PrRef } from './port'

export type BacklogEditChange = Exclude<
  BacklogChange,
  { type: EBacklogChange.LinkPullRequest | EBacklogChange.PullRequestMoved }
>

export type BacklogDraft = {
  title: string
  routineId: string | null
  problem: string
  evidence: string
  report?: string | undefined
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
    report: draft.report ?? '',
    basis: null,
    projectId,
    number,
    position,
    state: EBacklogState.Found,
    reason: null,
    sessionId: null,
    claimedAt: null,
    foundBySessionId: by.kind === EBacklogActor.Session ? by.sessionId : null,
    lastSessionId: null,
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
  await tx.announceBacklog(projectId)
  return item
}

export const steppedThrough = (args: {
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

const prepareChangeIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  change: BacklogChange
}): Promise<void> => {
  const { tx, scope, change } = args
  if (change.type !== EBacklogChange.Edit) return
  await requireRoutineIn({ tx, scope, routineId: change.fields.routineId })
}

export const changeBacklogItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  number: number
  changes: readonly BacklogEditChange[]
  place?: BacklogPlace | undefined
  pullRequest?: PrRef | undefined
  by: BacklogActor
  at: string
}): Promise<BacklogWrite> => {
  const { tx, scope, number, place, pullRequest, by, at } = args
  const { projectId } = scope
  for (const change of args.changes) await prepareChangeIn({ tx, scope, change })
  if (pullRequest !== undefined && by.kind === EBacklogActor.Session) {
    await lockClaimantIn({ tx, scope, sessionId: by.sessionId })
  }
  const changes =
    pullRequest === undefined
      ? args.changes
      : [await pullRequestLinkIn({ tx, pullRequest, by }), ...args.changes]
  await tx.lockBacklog(projectId)
  const held = await requireItemIn({ tx, scope, number })
  const step = steppedThrough({ item: held, changes, by, at })
  if (!step.ok) return { ok: false, item: held, refusal: step.refusal }
  if (place === undefined) {
    await writeStepIn({ tx, before: held, item: step.item, entries: step.entries })
    return { ok: true, item: step.item }
  }
  const { position, respaced } = await placedIn({ tx, projectId, number, place })
  const item = { ...step.item, position, updatedAt: at }
  const note = placeTextOf(place)
  const moved = backlogEntryOf({ kind: EBacklogEntryKind.Moved, by, note, at })
  await tx.writeBacklogSeats({ projectId, seats: respaced })
  await writeStepIn({ tx, before: held, item, entries: [...step.entries, moved] })
  return { ok: true, item }
}
