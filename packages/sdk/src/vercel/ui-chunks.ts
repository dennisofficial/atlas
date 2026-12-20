import type { UIMessageChunk } from 'ai'
import {
  loopStateOf,
  outstandingApprovalOf,
  type Event,
  type RecordEvent,
} from '@dltech/atlas-core'

import type { AgentEvent } from '../events'
import type { EventPolicyField, EventPolicyMark } from '../event-policy-types'
import { SdkInputError } from '../errors'
import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import { EAgentStatus, type AgentStatus } from '../lifecycle'
import { noRedaction, redactValue, type Redact } from '../redact'
import { coreEventsOf } from '../store-record'
import type { ChatMessage, ChatPart, RestoreChatOptions, RestoredToolResult } from './chat-types'
import type { StreamedUserMessage, UserMessagePart } from './user-messages'

/** A live agent event, or one stored thread row. A remote event is the same object after JSON. */
export type UiEvent = AgentEvent | RecordEvent

/** What `toUIMessageStream` accepts. Only `type` is read, so an event parsed from JSON fits. */
export type UiStreamSource =
  | readonly RecordEvent[]
  | AsyncIterable<{ type: string }>
  | Iterable<{ type: string }>

export type UiStreamOptions = RestoreChatOptions & {
  /** Rewrite text, tool input and tool output before it reaches the UI. */
  redact?: Redact | undefined
  /** The thread status when replaying stored rows. Without it an outstanding approval is found in the rows. */
  status?: AgentStatus | undefined
  /** Carry every delivered user message as a data part in event order: `true`, or a function that returns the part to emit. Default `false`. */
  includeUserMessages?:
    | boolean
    | ((message: StreamedUserMessage) => UserMessagePart | undefined)
    | undefined
}

export const FAILED_TOOL_TEXT = 'The tool call failed.'

export const redactOf = (redact: Redact | undefined): Redact => redact ?? noRedaction

export type StoredRow = Event | RecordEvent

export const isRecordRow = (row: StoredRow | undefined): row is RecordEvent =>
  row !== undefined && 'seq' in row && typeof row.seq === 'number' && 'id' in row

export const rowOf = (item: UiEvent): StoredRow | undefined => {
  if (item.type === 'event') return item.event
  const type: string = item.type
  if (type === 'stream-error') return undefined
  return 'seq' in item && typeof item.seq === 'number' ? item : undefined
}

/** Read an array as a stored thread, unwrapping events and refusing anything that is not a row. */
export const rowsOf = (items: readonly { type?: string }[]): RecordEvent[] => {
  const rows: RecordEvent[] = []
  for (const item of items) {
    const row = rowOf(item as UiEvent)
    if (!isRecordRow(row))
      throw new SdkInputError(
        `an array is a stored thread, and one of its items is a "${String(item.type)}" with no seq: pass stored rows, or an iterable for a live stream`,
      )
    rows.push(row)
  }
  return rows
}

export const statusOfRows = (rows: readonly unknown[]): AgentStatus => {
  const state = loopStateOf({ events: coreEventsOf(rows) })
  const callId = outstandingApprovalOf(state)
  return callId === undefined
    ? { status: EAgentStatus.Completed, pendingInputs: 0 }
    : { status: EAgentStatus.AwaitingApproval, callId, pendingInputs: 0 }
}

export const redactedText = (args: {
  redact: Redact
  kind: 'text' | 'reasoning'
  text: string
}): string => {
  const redacted = args.redact(args.text, { kind: args.kind })
  return typeof redacted === 'string' ? redacted : args.text
}

/** Redact the structured result a message carries, as the `final_answer` tool output it is. */
export const redactedMetadataOf = (args: {
  metadata: ChatMessage['metadata']
  redact: Redact
}): ChatMessage['metadata'] => {
  const metadata = args.metadata
  if (metadata === undefined || metadata.output === undefined) return metadata
  return {
    ...metadata,
    output: redactValue({
      redact: args.redact,
      value: metadata.output,
      kind: 'tool-output',
      toolName: FINAL_ANSWER_TOOL_NAME,
    }),
  }
}

/** The chunk a policy-approved user-message replacement becomes, or nothing when none remains. */
export const policyUserMessageChunkOf = (
  mark: EventPolicyMark | undefined,
): UIMessageChunk | undefined => {
  if (mark?.userMessage !== 'summary' || mark.part === undefined) return undefined
  return {
    type: mark.part.type,
    data: mark.part.data,
    ...(mark.part.id === undefined ? {} : { id: mark.part.id }),
  }
}

/** A raw tool input reaches the UI only when every input is shown. */
export const streamsRawToolInput = (policy: RestoreChatOptions['includeToolInputs']): boolean =>
  policy === true

export const inputForPolicy = (args: {
  policy: RestoreChatOptions['includeToolInputs']
  callId: string
  toolName: string
  input: unknown
  mark?: EventPolicyField | undefined
}): unknown => {
  if (args.mark === 'withheld') return undefined
  if (args.mark === 'summary') return args.input
  const policy = args.policy
  if (policy === undefined || policy === false) return undefined
  if (policy === true) return args.input
  return policy({ callId: args.callId, toolName: args.toolName, input: args.input })
}

export const shownOutputOf = (args: {
  policy: RestoreChatOptions['includeToolResults']
  callId: string
  toolName: string
  output: unknown
  modelText?: string | undefined
  redact: Redact
  mark?: EventPolicyField | undefined
}): { shown: false } | { shown: true; output: unknown } => {
  if (args.mark === 'withheld') return { shown: false }
  if (args.mark === 'summary') return { shown: true, output: args.output }
  const policy = args.policy
  if (policy === undefined || policy === false) return { shown: false }
  const row: RestoredToolResult = {
    callId: args.callId,
    toolName: args.toolName,
    output: args.output,
    ...(args.modelText === undefined ? {} : { modelText: args.modelText }),
  }
  const value = policy === true ? (args.output ?? args.modelText ?? null) : policy(row)
  if (value === undefined) return { shown: false }
  return {
    shown: true,
    output: redactValue({
      redact: args.redact,
      value,
      kind: 'tool-output',
      toolName: args.toolName,
    }),
  }
}

export const shownErrorOf = (args: {
  policy: RestoreChatOptions['includeToolResults']
  callId: string
  toolName: string
  error: string
  redact: Redact
  mark?: EventPolicyField | undefined
}): string => {
  if (args.mark !== undefined) return args.error
  const policy = args.policy
  if (policy === undefined || policy === false) return FAILED_TOOL_TEXT
  const shown =
    policy === true
      ? args.error
      : policy({ callId: args.callId, toolName: args.toolName, output: undefined })
  return typeof shown === 'string'
    ? redactedText({ redact: args.redact, kind: 'text', text: shown })
    : FAILED_TOOL_TEXT
}

type ToolPart = Extract<ChatPart, { type: 'dynamic-tool' }>

export const toolChunks = (args: {
  callId: string
  toolName: string
  input: unknown
  state: ToolPart['state']
  redact: Redact
  output?: unknown
  errorText?: string
  approval?: { id: string; requestReason?: string | undefined }
}): UIMessageChunk[] => {
  const input = redactValue({
    redact: args.redact,
    value: args.input,
    kind: 'tool-input',
    toolName: args.toolName,
  })
  const chunks: UIMessageChunk[] = [
    {
      type: 'tool-input-available',
      toolCallId: args.callId,
      toolName: args.toolName,
      input,
      dynamic: true,
    },
  ]
  if (args.state === 'output-error')
    return [
      ...chunks,
      {
        type: 'tool-output-error',
        toolCallId: args.callId,
        errorText:
          args.errorText === undefined
            ? FAILED_TOOL_TEXT
            : redactedText({ redact: args.redact, kind: 'text', text: args.errorText }),
      },
    ]
  if (args.state === 'output-denied')
    return [...chunks, { type: 'tool-output-denied', toolCallId: args.callId }]
  if (args.state === 'output-available') {
    const output = redactValue({
      redact: args.redact,
      value: args.output,
      kind: 'tool-output',
      toolName: args.toolName,
    })
    return [...chunks, { type: 'tool-output-available', toolCallId: args.callId, output }]
  }
  if (args.state === 'approval-requested' && args.approval !== undefined) {
    const reason = args.approval.requestReason
    if (reason === undefined || reason === '')
      return [
        ...chunks,
        { type: 'tool-approval-request', approvalId: args.approval.id, toolCallId: args.callId },
      ]
    return [
      ...chunks,
      {
        type: 'tool-approval-request',
        approvalId: args.approval.id,
        toolCallId: args.callId,
        reason: redactedText({ redact: args.redact, kind: 'text', text: reason }),
      },
    ]
  }
  return chunks
}

export const blockChunks = (args: {
  id: string
  kind: 'text' | 'reasoning'
  text: string
  redact: Redact
}): UIMessageChunk[] => {
  const text = redactedText({ redact: args.redact, kind: args.kind, text: args.text })
  if (args.kind === 'text')
    return [
      { type: 'text-start', id: args.id },
      { type: 'text-delta', id: args.id, delta: text },
      { type: 'text-end', id: args.id },
    ]
  return [
    { type: 'reasoning-start', id: args.id },
    { type: 'reasoning-delta', id: args.id, delta: text },
    { type: 'reasoning-end', id: args.id },
  ]
}

const partChunks = (args: { part: ChatPart; index: number; redact: Redact }): UIMessageChunk[] => {
  const part = args.part
  const id = `p${args.index}`
  if (part.type === 'text')
    return blockChunks({ id, kind: 'text', text: part.text, redact: args.redact })
  if (part.type === 'reasoning')
    return blockChunks({ id, kind: 'reasoning', text: part.text, redact: args.redact })
  if (part.type !== 'dynamic-tool') return []
  return toolChunks({
    callId: part.toolCallId,
    toolName: part.toolName,
    input: part.input,
    state: part.state,
    redact: args.redact,
    ...(part.state === 'output-available' ? { output: part.output } : {}),
    ...(part.state === 'output-error' ? { errorText: part.errorText } : {}),
    ...(part.state === 'approval-requested' ? { approval: part.approval } : {}),
  })
}

export const messageChunks = (args: {
  message: ChatMessage
  redact: Redact
  leading?: readonly UIMessageChunk[] | undefined
}): UIMessageChunk[] => {
  if (args.message.role !== 'assistant') return []
  const chunks: UIMessageChunk[] = [{ type: 'start', messageId: args.message.id }]
  chunks.push(...(args.leading ?? []))
  for (const [index, part] of args.message.parts.entries())
    chunks.push(...partChunks({ part, index, redact: args.redact }))
  if (args.message.metadata !== undefined)
    chunks.push({
      type: 'message-metadata',
      messageMetadata: redactedMetadataOf({
        metadata: args.message.metadata,
        redact: args.redact,
      }),
    })
  return chunks
}
