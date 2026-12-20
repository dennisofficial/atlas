import type { UIMessageChunk } from 'ai'
import { ELane, type EventBody } from '@dltech/atlas-core'

import { redactText, type Redact } from '../redact'

/** One user message as the UI stream carries it, in the thread order the agent saw it. */
export type StreamedUserMessage = {
  id: string
  lane: ELane
  text: string
  from: string | undefined
  receivedAt: string | undefined
  /** The id the sender gave the message, so a client can match it to its own request. */
  requestId: string | undefined
}

/** The data part a user message becomes. A `data-*` part with an id the client can reconcile. */
export type UserMessagePart = {
  type: `data-${string}`
  id?: string | undefined
  data: unknown
}

export type UserMessagePolicy =
  | boolean
  | ((message: StreamedUserMessage) => UserMessagePart | undefined)
  | undefined

export const USER_MESSAGE_PART_TYPE = 'data-user-message'

type SaidRow = Extract<EventBody, { type: 'user-said' }> & { id: string; at: string }

export const userMessageOf = (args: { row: SaidRow }): StreamedUserMessage => ({
  id: args.row.id,
  lane: args.row.lane ?? ELane.Operator,
  text: args.row.text,
  from: args.row.sender?.session,
  receivedAt: args.row.at,
  requestId: args.row.requestId,
})

export const redactedUserMessageOf = (args: {
  message: StreamedUserMessage
  redact: Redact
}): StreamedUserMessage => ({
  ...args.message,
  text: redactText(args.redact, args.message.text),
  ...(args.message.from === undefined ? {} : { from: redactText(args.redact, args.message.from) }),
})

/** The chunk a delivered user message becomes, or nothing when the option is off or the mapper declines. */
export const userMessageChunkOf = (args: {
  policy: UserMessagePolicy
  message: StreamedUserMessage
}): UIMessageChunk | undefined => {
  const policy = args.policy
  if (policy === undefined || policy === false) return undefined
  if (policy === true)
    return { type: USER_MESSAGE_PART_TYPE, id: args.message.id, data: args.message }
  const part = policy(args.message)
  if (part === undefined) return undefined
  return {
    type: part.type,
    data: part.data,
    ...(part.id === undefined ? {} : { id: part.id }),
  }
}
