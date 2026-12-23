import type { UIMessage } from 'ai'
import type { ModelUsage } from '@dltech/atlas-core'

import type { AgentStatus } from '../lifecycle'
import type { Redact } from '../redact'

export type ChatMetadata = {
  interrupted?: true | undefined
  stopped?: true | undefined
  handedOff?: true | undefined
  /** The id the sender gave the user message, kept apart from the record `id`. */
  requestId?: string | undefined
  /** The validated result of a structured-output turn, as the finish call carried it. */
  output?: unknown
  /** The model step's spend, on the message that drew the step. */
  usage?: ModelUsage | undefined
  /** Why the turn failed, on the message the failure closed. */
  error?: string | undefined
}

export type ChatMessage = UIMessage<ChatMetadata>

export type ChatPart = ChatMessage['parts'][number]

export type RestoredToolResult = {
  callId: string
  toolName: string
  output: unknown
  modelText?: string | undefined
  error?: string | undefined
}

export type RestoredToolInput = {
  callId: string
  toolName: string
  input: unknown
}

export type RestoreChatOptions = {
  /** Include assistant reasoning parts. Default `false`. */
  includeReasoning?: boolean | undefined
  /** Include `user-said` rows from lanes other than the operator's. Default `false`. */
  includeOtherLanes?: boolean | undefined
  /** Include inline user images and files as file parts. Default `false`. */
  includeAttachments?: boolean | undefined
  /** Include tool call inputs other than the one a pending approval needs, or a function that returns the value to show. Default `false`. */
  includeToolInputs?: boolean | ((call: RestoredToolInput) => unknown | undefined) | undefined
  /** Include recorded tool results: `true`, or a function that returns the value to show. Default `false`. */
  includeToolResults?: boolean | ((row: RestoredToolResult) => unknown) | undefined
  /** Rewrite every string of the projected messages and the pending approval. Default none. */
  redact?: Redact | undefined
  /** Draw one message per turn, or one per model step of the turn. Default `'turn'`. */
  messagePer?: 'turn' | 'step' | undefined
}

export type RestoredApproval = {
  callId: string
  toolName: string
  input: unknown
  reason: string
}

export type RestoredChat = {
  status: AgentStatus
  messages: ChatMessage[]
  pendingApproval?: RestoredApproval | undefined
}
