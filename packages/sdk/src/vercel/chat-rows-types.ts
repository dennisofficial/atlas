import type { RecordEvent } from '@dltech/atlas-core'

import type { EventPolicyField, EventPolicyMark } from '../event-policy-types'
import type { ChatMetadata, ChatPart } from './chat-types'
import type { StepTracker } from './step-tracker'
import type { UiStreamOptions } from './ui-chunks'

export type SaidRow = Extract<RecordEvent, { type: 'user-said' }>

export type ToolResult = {
  output: unknown
  modelText?: string | undefined
  error?: string | undefined
}

export type ToolCall = {
  callId: string
  toolName: string
  input: unknown
  requested: boolean
  reason: string
  answered: boolean
  denied: boolean
  result: ToolResult | undefined
  placed: boolean
  inputMark?: EventPolicyField | undefined
  resultMark?: EventPolicyField | undefined
}

export type Item =
  | { kind: 'text'; text: string }
  | { kind: 'reasoning'; text: string }
  | { kind: 'part'; part: ChatPart }
  | { kind: 'tool'; callId: string }

export type Draft = {
  id: string
  role: 'user' | 'assistant'
  metadata: ChatMetadata | undefined
  items: Item[]
  /** The run whose turn drew this message, so turn-level metadata can find it. */
  runId?: string | undefined
  said?: SaidRow | undefined
  mark?: EventPolicyMark | undefined
}

export type Projection = {
  drafts: Draft[]
  calls: Map<string, ToolCall>
  finish: Set<string>
  awaitingCallId: string | undefined
  options: UiStreamOptions
  steps: StepTracker
  /** The failure message of each run, as `run-failed` and `turn-failed` rows carried it. */
  failures: Map<string, string>
}
