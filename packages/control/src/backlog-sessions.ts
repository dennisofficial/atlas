import { type BacklogItem, EMessageOrigin, type EPublisher } from '@dltech/atlas-core'
import type { SessionModelAsk } from '@dltech/atlas-models'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import type { BacklogScope } from './backlog-tx-helpers'
import { postIn } from './inbox-ops'
import type { ControlTx } from './port'
import { createSessionIn } from './session-ops'

export type FreshSession = { sessionId: string; mainThreadId: string }

export const postOperatorTextIn = async (args: {
  tx: ControlTx
  sessionId: string
  text: string
  at: string
}): Promise<void> => {
  await postIn({
    tx: args.tx,
    sessionId: args.sessionId,
    kind: INBOX_KIND_MESSAGE,
    payload: JSON.stringify({ text: args.text, via: EMessageOrigin.Operator }),
    at: args.at,
  })
}

export const openItemSessionIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  session: FreshSession
  item: BacklogItem
  text: string
  model?: SessionModelAsk | undefined
  routineId?: string | undefined
  publisher?: EPublisher | undefined
  at: string
}): Promise<string> => {
  const { tx, scope, session, item, text, model, routineId, publisher, at } = args
  const { modelRef } = await createSessionIn({
    tx,
    ...scope,
    ...session,
    title: item.title,
    model,
    routineId,
    publisher,
    at,
  })
  await postOperatorTextIn({ tx, sessionId: session.sessionId, text, at })
  return modelRef
}
