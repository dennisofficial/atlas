import { type BacklogAnswerChoice, backlogAnswerOf } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary, BacklogItemView } from '@dltech/atlas-protocol'

import type { BacklogApi } from './backlog-api'

export type IAnsweredNotice = {
  projectId: string
  number: number
  title: string
  sessionId: string | null
  sessionTitle: string | null
}

export type TAnswerResult =
  | { ok: true; notice: IAnsweredNotice }
  | { ok: false; message: string }
  | undefined

export const decisionKeyOf = (
  item: Pick<BacklogItemSummary, 'projectId' | 'number' | 'decision'>,
): string => `${item.projectId}:${item.number}:${item.decision?.askedAt ?? ''}`

const sessionTitleIn = ({
  item,
  sessionId,
}: {
  item: BacklogItemView
  sessionId: string | null
}): string | null => {
  if (sessionId === null) return null
  const link = Object.values(item.sessions).find((held) => held?.sessionId === sessionId)
  if (link !== undefined && link !== null) return link.title
  return item.sessionId === sessionId ? item.holderTitle : null
}

export const sendBacklogAnswer = async ({
  client,
  item,
  choice,
}: {
  client: BacklogApi
  item: BacklogItemSummary
  choice: BacklogAnswerChoice
}): Promise<TAnswerResult> => {
  if (item.decision === null) return undefined
  const answer = backlogAnswerOf({ decision: item.decision, choice })
  if (answer === undefined) return undefined
  const { projectId, number } = item
  const output = await client.answer({ projectId, number, ...answer })
  if (!output.ok) return { ok: false, message: output.message }
  const { sessionId } = output
  return {
    ok: true,
    notice: {
      projectId,
      number,
      title: output.item.title,
      sessionId,
      sessionTitle: sessionTitleIn({ item: output.item, sessionId }),
    },
  }
}
