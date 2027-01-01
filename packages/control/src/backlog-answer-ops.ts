import {
  type BacklogActor,
  type BacklogAnswerDraft,
  type BacklogItem,
  type BacklogRefusal,
  backlogAnswerText,
  backlogStartText,
  claimBacklogItem,
  EBacklogChange,
  type EPublisher,
  stepBacklogItem,
} from '@dltech/atlas-core'
import type { SessionModelAsk } from '@dltech/atlas-models'

import { boardIn } from './backlog-claim-ops'
import { type FreshSession, openItemSessionIn, postOperatorTextIn } from './backlog-sessions'
import {
  type BacklogScope,
  type BacklogWrite,
  requireItemIn,
  writeStepIn,
} from './backlog-tx-helpers'
import { BacklogAnswerOvertakenError, BacklogInvalidError } from './errors'
import type { ControlSessionRow, ControlTx } from './port'
import { archiveIn } from './session-ops'
import { isReadableSession } from './session-rows'

export type BacklogAnswerRequest = {
  number: number
  askedAt: string
  answer: BacklogAnswerDraft
  fresh: FreshSession
}

export type BacklogAnswerDelivery = {
  sessionId: string
  restoredSessionIds: readonly string[]
  newSessionModelRef: string | null
}

export type BacklogAnswered = { write: BacklogWrite; delivery: BacklogAnswerDelivery | null }

type Asker = { session: ControlSessionRow; canWake: boolean }

const QUESTION_CHANGED = 'the question changed, read the item again'

const requireSameQuestion = (args: { item: BacklogItem; askedAt: string }): void => {
  const { decision } = args.item
  if (decision === null || decision.askedAt === args.askedAt) return
  throw new BacklogInvalidError(QUESTION_CHANGED)
}

const lockAskerIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  sessionId: string
}): Promise<Asker | undefined> => {
  const { tx, scope, sessionId } = args
  await tx.lockPodRetire(sessionId)
  const session = await tx.lockSession(sessionId)
  if (session === undefined) return undefined
  const owned = session.userId === scope.userId && session.projectId === scope.projectId
  return { session, canWake: owned && isReadableSession(session) }
}

const wakeableIn = async (args: {
  tx: ControlTx
  asker: Asker | undefined
  at: string
}): Promise<{ sessionId: string; restoredSessionIds: readonly string[] } | undefined> => {
  const { tx, asker, at } = args
  if (asker === undefined || !asker.canWake) return undefined
  const { sessionId, archivedAt } = asker.session
  if (archivedAt === null) return { sessionId, restoredSessionIds: [] }
  const descendants = await archiveIn({ tx, sessionId, archivedAt: null, at })
  return { sessionId, restoredSessionIds: [sessionId, ...descendants] }
}

const routineOfRunIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  routineId: string | null
}): Promise<{ routineId: string; model: SessionModelAsk; publisher: EPublisher } | undefined> => {
  if (args.routineId === null) return undefined
  const routine = await args.tx.readRoutine(args.routineId)
  if (routine?.userId !== args.scope.userId || routine.projectId !== args.scope.projectId) {
    return undefined
  }
  return {
    routineId: routine.routineId,
    publisher: routine.publisher,
    model: {
      ref: routine.modelRef ?? undefined,
      effort: routine.modelEffort ?? undefined,
      fast: routine.modelFast ?? undefined,
    },
  }
}

const deliverIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  item: BacklogItem
  refusal: BacklogRefusal | undefined
  awake: { sessionId: string; restoredSessionIds: readonly string[] } | undefined
  fresh: FreshSession
  routineId: string | null
  at: string
}): Promise<BacklogAnswerDelivery> => {
  const { tx, scope, item, refusal, awake, fresh, at } = args
  if (awake !== undefined) {
    const text = backlogAnswerText({ item, refusal })
    await postOperatorTextIn({ tx, sessionId: awake.sessionId, text, at })
    return { ...awake, newSessionModelRef: null }
  }
  const routine = await routineOfRunIn({ tx, scope, routineId: args.routineId })
  const newSessionModelRef = await openItemSessionIn({
    tx,
    scope,
    session: fresh,
    item,
    text: backlogStartText({ item, refusal }),
    ...routine,
    at,
  })
  return { sessionId: fresh.sessionId, restoredSessionIds: [], newSessionModelRef }
}

export const answerBacklogItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  request: BacklogAnswerRequest
  by: BacklogActor
  at: string
}): Promise<BacklogAnswered> => {
  const { tx, scope, request, by, at } = args
  const { number, askedAt, fresh } = request
  const change = { type: EBacklogChange.Answer as const, ...request.answer }
  const answered = (item: BacklogItem) => stepBacklogItem({ item, change, by, at })

  const seen = await requireItemIn({ tx, scope, number })
  requireSameQuestion({ item: seen, askedAt })
  const preview = answered(seen)
  if (!preview.ok) {
    return { write: { ok: false, item: seen, refusal: preview.refusal }, delivery: null }
  }
  if (preview.item === seen) return { write: { ok: true, item: seen }, delivery: null }

  const askedBy = seen.decision?.askedBy ?? null
  const asker = askedBy === null ? undefined : await lockAskerIn({ tx, scope, sessionId: askedBy })
  const awake = await wakeableIn({ tx, asker, at })
  await tx.lockBacklog(scope.projectId)
  const before = await requireItemIn({ tx, scope, number })
  requireSameQuestion({ item: before, askedAt })
  const step = answered(before)
  const isOvertaken = !step.ok || step.item === before
  if (isOvertaken && (awake?.restoredSessionIds.length ?? 0) > 0) {
    throw new BacklogAnswerOvertakenError(number)
  }
  if (!step.ok) {
    return { write: { ok: false, item: before, refusal: step.refusal }, delivery: null }
  }
  if (step.item === before) return { write: { ok: true, item: before }, delivery: null }
  if (askedBy === null) {
    await writeStepIn({ tx, before, item: step.item, entries: step.entries })
    return { write: { ok: true, item: step.item }, delivery: null }
  }

  const sessionId = awake?.sessionId ?? fresh.sessionId
  const board = await boardIn({ tx, projectId: scope.projectId, number })
  const claim = claimBacklogItem({
    item: step.item,
    sessionId,
    area: before.area,
    board,
    by,
    at,
  })
  const item = claim.ok ? claim.item : step.item
  const delivery = await deliverIn({
    tx,
    scope,
    item,
    refusal: claim.ok ? undefined : claim.refusal,
    awake,
    fresh,
    routineId: asker?.session.routineId ?? before.routineId,
    at,
  })
  const entries = [...step.entries, ...(claim.ok ? claim.entries : [])]
  await writeStepIn({ tx, before, item, entries })
  return { write: { ok: true, item }, delivery }
}
