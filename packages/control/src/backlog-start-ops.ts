import {
  type BacklogActor,
  type BacklogItem,
  type BacklogRefusal,
  backlogStartText,
  backlogTalkText,
  claimBacklogItem,
  EBacklogChange,
  stepBacklogItem,
} from '@dltech/atlas-core'
import type { SessionModelAsk } from '@dltech/atlas-models'

import { boardIn } from './backlog-claim-ops'
import { type FreshSession, openItemSessionIn } from './backlog-sessions'
import {
  type BacklogScope,
  type BacklogWrite,
  requireItemIn,
  writeStepIn,
} from './backlog-tx-helpers'
import type { ControlTx } from './port'

export type BacklogStartRequest = FreshSession & {
  number: number
  text?: string | undefined
  model?: SessionModelAsk | undefined
}

export type BacklogTalkRequest = BacklogStartRequest & { text: string }

export type BacklogStart = { write: BacklogWrite; modelRef: string | null }

type OpenArgs<T> = {
  tx: ControlTx
  scope: BacklogScope
  request: T
  by: BacklogActor
  at: string
}

const refusedStart = (args: { item: BacklogItem; refusal: BacklogRefusal }): BacklogStart => ({
  write: { ok: false, ...args },
  modelRef: null,
})

const sessionOf = ({ sessionId, mainThreadId }: FreshSession): FreshSession => ({
  sessionId,
  mainThreadId,
})

export const startBacklogItemIn = async (
  args: OpenArgs<BacklogStartRequest>,
): Promise<BacklogStart> => {
  const { tx, scope, request, by, at } = args
  const { number, sessionId, model } = request
  await tx.lockBacklog(scope.projectId)
  const before = await requireItemIn({ tx, scope, number })
  const board = await boardIn({ tx, projectId: scope.projectId, number })
  const claimed = claimBacklogItem({ item: before, sessionId, board, by, at })
  if (!claimed.ok) return refusedStart({ item: before, refusal: claimed.refusal })
  const { item, entries } = claimed
  const text = backlogStartText({ item, note: request.text })
  const session = sessionOf(request)
  const modelRef = await openItemSessionIn({ tx, scope, session, item, text, model, at })
  await writeStepIn({ tx, before, item, entries })
  return { write: { ok: true, item }, modelRef }
}

export const talkAboutBacklogItemIn = async (
  args: OpenArgs<BacklogTalkRequest>,
): Promise<BacklogStart> => {
  const { tx, scope, request, by, at } = args
  const { number, sessionId, model } = request
  await tx.lockBacklog(scope.projectId)
  const before = await requireItemIn({ tx, scope, number })
  const change = { type: EBacklogChange.Discuss as const, sessionId }
  const step = stepBacklogItem({ item: before, change, by, at })
  if (!step.ok) return refusedStart({ item: before, refusal: step.refusal })
  const { item, entries } = step
  const text = backlogTalkText({ item, note: request.text })
  const session = sessionOf(request)
  const modelRef = await openItemSessionIn({ tx, scope, session, item, text, model, at })
  await writeStepIn({ tx, before, item, entries })
  return { write: { ok: true, item }, modelRef }
}
