import { ELane } from '@dltech/atlas-core'

import type { SendInput } from '../types'
import { headersOf, isRecord } from './http'
import type { InboxMessage } from './server'
import { RemoteHttpError } from './errors'
import type { RemoteAuth, RemoteFetch } from './types'

const SEND_LANES: readonly InboxMessage['lane'][] = [
  ELane.Operator,
  ELane.Agent,
  ELane.Notice,
  ELane.Untrusted,
]

const laneOf = (value: unknown): InboxMessage['lane'] => SEND_LANES.find((lane) => lane === value)

const messageOf = (value: unknown): InboxMessage | undefined => {
  if (!isRecord(value)) return undefined
  if (typeof value.id !== 'string' || value.id === '') return undefined
  if (typeof value.text !== 'string') return undefined
  const lane = laneOf(value.lane)
  return {
    id: value.id,
    text: value.text,
    ...(lane === undefined ? {} : { lane }),
    ...(typeof value.from === 'string' ? { from: value.from } : {}),
  }
}

const messagesOf = (value: unknown): InboxMessage[] | undefined => {
  if (!isRecord(value) || !Array.isArray(value.messages)) return undefined
  const messages = value.messages.map(messageOf)
  if (messages.some((message) => message === undefined)) return undefined
  return messages.filter((message): message is InboxMessage => message !== undefined)
}

const inputOf = (message: InboxMessage): SendInput => ({
  text: message.text,
  requestId: message.id,
  ...(message.lane === undefined ? {} : { lane: message.lane }),
  ...(message.from === undefined ? {} : { from: message.from }),
})

export type PullInboxOptions = RemoteAuth & {
  /** The absolute URL of `inboxHandler`. */
  url: string
  /** The stream whose inbox to read. */
  streamId: string
  fetch?: RemoteFetch | undefined
  agent: {
    enqueue(input: SendInput, options?: { idempotencyKey?: string | undefined }): Promise<number>
    /** Reads how many messages wait in the inbox after the pull. */
    status?(): Promise<{ pendingInputs: number }>
  }
}

export type PullInboxResult = {
  /** How many messages the pull read and handed to the inbox, which a repeat pull reports again. */
  enqueued: number
  /** How many messages wait in the inbox after the pull, so a repeat does not grow it. */
  pending: number
}

const pendingOf = async (agent: PullInboxOptions['agent']): Promise<number> => {
  if (agent.status === undefined) return 0
  return (await agent.status()).pendingInputs
}

/**
 * Read a sandboxed agent's waiting messages, enqueue each into its durable inbox, then ack them.
 * A repeated pull enqueues one row per message, because the message id is the idempotency key. A
 * failed ack is not an error: the next pull delivers the same messages and dedups them again.
 */
export const pullInbox = async (options: PullInboxOptions): Promise<PullInboxResult> => {
  const client = options.fetch ?? fetch
  const url = new URL(options.url)
  url.searchParams.set('stream', options.streamId)
  const response = await client(url, {
    method: 'GET',
    headers: await headersOf(options, { accept: 'application/json' }),
  })
  if (!response.ok)
    throw new RemoteHttpError({
      what: 'inbox',
      status: response.status,
      url: url.toString(),
    })
  const messages = messagesOf(await response.json())
  if (messages === undefined) throw new Error('The inbox reply has no messages.')
  const ids: string[] = []
  for (const message of messages) {
    await options.agent.enqueue(inputOf(message), { idempotencyKey: message.id })
    ids.push(message.id)
  }
  if (ids.length === 0) return { enqueued: 0, pending: await pendingOf(options.agent) }
  try {
    await client(options.url, {
      method: 'POST',
      headers: await headersOf(options, { 'content-type': 'application/json' }),
      body: JSON.stringify({ streamId: options.streamId, ids }),
    })
  } catch {}
  return { enqueued: ids.length, pending: await pendingOf(options.agent) }
}
