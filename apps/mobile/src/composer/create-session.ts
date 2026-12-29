import { sessionCreateInputOf } from '@dltech/atlas-client/session'
import type { Attachment } from '@dltech/atlas-core'
import type { SessionCreateInput } from '@dltech/atlas-protocol'

import { stagedStore } from '../thread/session/staged-store'

export type CreateSessionApi = {
  sessions: {
    create: {
      mutate(input: SessionCreateInput): Promise<{ sessionId: string }>
    }
  }
}

export const createSession = async (args: {
  api: CreateSessionApi
  projectId: string | null
  clientId: string
  text: string
  attachments?: readonly Attachment[] | undefined
  model?: string | undefined
  effort?: string | undefined
  fast?: boolean | undefined
}): Promise<string> => {
  const attachments = args.attachments ?? []
  const { sessionId } = await args.api.sessions.create.mutate(
    sessionCreateInputOf({
      projectId: args.projectId,
      model: args.model,
      effort: args.effort,
      fast: args.fast,
      firstMessage: {
        text: args.text,
        clientId: args.clientId,
        ...(attachments.length === 0 ? {} : { attachments: [...attachments] }),
      },
    }),
  )
  stagedStore.stage({
    sessionId,
    message: { clientId: args.clientId, text: args.text, attachments },
  })
  return sessionId
}
