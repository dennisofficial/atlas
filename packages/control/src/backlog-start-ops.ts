import {
  type BacklogActor,
  type BacklogAnswerDraft,
  type BacklogChange,
  type BacklogItem,
  type BacklogRefusal,
  backlogStartText,
  claimBacklogItem,
  EBacklogChange,
  EMessageOrigin,
} from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'
import type { SessionModelAsk } from '@dltech/atlas-models'

import { boardIn } from './backlog-claim-ops'
import { steppedThrough } from './backlog-ops'
import {
  type BacklogScope,
  type BacklogWrite,
  requireItemIn,
  writeStepIn,
} from './backlog-tx-helpers'
import { postIn } from './inbox-ops'
import type { ControlTx } from './port'
import { createSessionIn } from './session-ops'

export type BacklogStartRequest = {
  number: number
  sessionId: string
  mainThreadId: string
  answer?: BacklogAnswerDraft | undefined
  text?: string | undefined
  model?: SessionModelAsk | undefined
}

export type BacklogStart = { write: BacklogWrite; modelRef: string | null }

const refusedStart = (args: { item: BacklogItem; refusal: BacklogRefusal }): BacklogStart => ({
  write: { ok: false, ...args },
  modelRef: null,
})

const answerChangesOf = (answer: BacklogAnswerDraft | undefined): readonly BacklogChange[] =>
  answer === undefined ? [] : [{ type: EBacklogChange.Answer, ...answer }]

export const startBacklogItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  request: BacklogStartRequest
  by: BacklogActor
  at: string
}): Promise<BacklogStart> => {
  const { tx, scope, request, by, at } = args
  const { number, sessionId, mainThreadId } = request
  await tx.lockBacklog(scope.projectId)
  const before = await requireItemIn({ tx, scope, number })
  const answered = steppedThrough({
    item: before,
    changes: answerChangesOf(request.answer),
    by,
    at,
  })
  if (!answered.ok) return refusedStart({ item: before, refusal: answered.refusal })
  const board = await boardIn({ tx, projectId: scope.projectId, number })
  const claimed = claimBacklogItem({ item: answered.item, sessionId, board, by, at })
  if (!claimed.ok) return refusedStart({ item: before, refusal: claimed.refusal })
  const { item } = claimed
  const { modelRef } = await createSessionIn({
    tx,
    ...scope,
    sessionId,
    mainThreadId,
    title: item.title,
    model: request.model,
    at,
  })
  await postIn({
    tx,
    sessionId,
    kind: INBOX_KIND_MESSAGE,
    payload: JSON.stringify({
      text: backlogStartText({ item, note: request.text }),
      via: EMessageOrigin.Operator,
    }),
    at,
  })
  const entries = [...answered.entries, ...claimed.entries]
  await writeStepIn({ tx, before, item, entries })
  return { write: { ok: true, item }, modelRef }
}
