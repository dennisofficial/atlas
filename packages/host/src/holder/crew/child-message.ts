import {
  INBOX_KIND_EVENT,
  inboxEventPayloadOf,
  type Attachment,
  type ThreadId,
} from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import { messagePayloadOf } from './child-reports'

export type CrewSender = { agentId: ThreadId; agentType: string; intent: string }

const attachedOf = (attachments: readonly Attachment[] | undefined) =>
  attachments === undefined ? {} : { attachments }

const siblingEventOf = (args: {
  text: string
  from: CrewSender
  clientId?: string | undefined
  attachments?: readonly Attachment[] | undefined
}): string =>
  inboxEventPayloadOf({
    event: {
      type: 'agent-reported',
      agentId: args.from.agentId,
      agentType: args.from.agentType,
      intent: args.from.intent,
      prose: args.text,
      ...attachedOf(args.attachments),
    },
    ...(args.clientId === undefined ? {} : { clientId: args.clientId }),
  })

export const inboxInputOf = (args: {
  text: string
  from?: CrewSender | undefined
  clientId?: string | undefined
  attachments?: readonly Attachment[] | undefined
}): { kind: string; payload: string } =>
  args.from === undefined
    ? {
        kind: INBOX_KIND_MESSAGE,
        payload: messagePayloadOf({
          text: args.text,
          ...(args.clientId === undefined ? {} : { clientId: args.clientId }),
          ...attachedOf(args.attachments),
        }),
      }
    : {
        kind: INBOX_KIND_EVENT,
        payload: siblingEventOf({
          text: args.text,
          from: args.from,
          ...(args.clientId === undefined ? {} : { clientId: args.clientId }),
          ...attachedOf(args.attachments),
        }),
      }
