import type { Attachment, SaidUpload } from '@dltech/atlas-core'
import { messageInputOf, sessionCreateInputOf } from '@dltech/atlas-client/session'
import { EOutgoingPlacement } from '@dltech/atlas-client/stream'
import type {
  SessionCreateInput,
  SessionCreateOutput,
  SessionPostInput,
  SessionPostOutput,
} from '@dltech/atlas-protocol'

import { stageMessage } from './staged-store'

export type SessionsApi = {
  create(input: SessionCreateInput): Promise<SessionCreateOutput>
  post(input: SessionPostInput): Promise<SessionPostOutput>
}

export async function createSessionWithMessage(args: {
  api: SessionsApi
  projectId?: string | null
  text: string
  media: readonly Attachment[]
  uploads: readonly SaidUpload[]
  model?: string | undefined
  effort?: string | undefined
  fast?: boolean | undefined
}): Promise<string> {
  const clientId = crypto.randomUUID()
  const at = new Date().toISOString()
  const firstMessage = messageInputOf({
    text: args.text,
    clientId,
    media: args.media,
    uploads: args.uploads,
  })
  const { sessionId } = await args.api.create(
    sessionCreateInputOf({
      projectId: args.projectId,
      model: args.model,
      effort: args.effort,
      fast: args.fast,
      firstMessage,
    }),
  )
  stageMessage({
    sessionId,
    message: {
      clientId,
      text: args.text,
      attachments: firstMessage.attachments ?? [],
      placement: EOutgoingPlacement.Queue,
      at,
    },
  })
  return sessionId
}
