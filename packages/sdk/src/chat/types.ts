import type { ActionEvent, Chat, Message, Thread } from 'chat'

import type { Redact } from '../redact'
import type { Agent } from '../types'

export type ChatThread = Pick<Thread, 'id' | 'post' | 'subscribe'>

export type ChatMessage = Message

export type ChatAction = ActionEvent

/** A Chat SDK bot: the `Chat` instance from `chat`, narrowed to the handlers the bridge registers. */
export type ChatBot = Pick<Chat, 'onNewMention' | 'onSubscribedMessage'> & {
  onAction(ids: string[], handler: (event: ChatAction) => void | Promise<void>): void
}

export type ChatAgentOptions = {
  /** The Chat SDK instance whose messages the agent answers. */
  bot: ChatBot
  /** Builds one Atlas agent per chat thread. The bridge calls it once per thread and reuses it. */
  agent: (args: { threadId: string }) => Agent | Promise<Agent>
  /** Rewrite text before it reaches the channel. Defaults to the agent's own redactor. */
  redact?: Redact | undefined
  /** Follow a thread after the first mention. Defaults to true. */
  subscribe?: boolean | undefined
  /** Offer Approve and Deny buttons when a tool call needs a person. Defaults to true. */
  approvals?: boolean | undefined
  /** Write each message to the agent's durable inbox, keyed by the platform message id. */
  inbox?: boolean | undefined
  /** Receives a handler failure. Defaults to `console.error`. */
  onError?: ((error: unknown) => void) | undefined
}

export type ChatAgentHandle = {
  /** The Atlas thread id for one Chat SDK thread. */
  threadIdOf(thread: ChatThread): string
  /** The agent for one Chat SDK thread, built on first use. */
  agentFor(thread: ChatThread): Promise<Agent>
}
