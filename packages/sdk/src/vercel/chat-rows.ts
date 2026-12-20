import { ELane, type RecordEvent } from '@dltech/atlas-core'

import {
  eventPolicyMarkOf,
  type EventPolicyField,
  type EventPolicyMark,
} from '../event-policy-types'
import { EAgentStatus, type AgentStatus } from '../lifecycle'
import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import type { ChatMetadata, ChatPart, RestoreChatOptions } from './chat-types'
import { attachmentPartsOf } from './chat-attachments'
import type { UserMessagePart } from './user-messages'

type SaidRow = Extract<RecordEvent, { type: 'user-said' }>
type AssistantRow = Extract<RecordEvent, { type: 'assistant-said' }>
type CalledRow = Extract<RecordEvent, { type: 'tool-called' }>
type DeniedRow = Extract<RecordEvent, { type: 'tool-denied' }>
type RequestedRow = Extract<RecordEvent, { type: 'approval-requested' }>
type AnsweredRow = Extract<RecordEvent, { type: 'approval-answered' }>
type ResultRow = Extract<RecordEvent, { type: 'tool-result' }>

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
  said?: SaidRow | undefined
  mark?: EventPolicyMark | undefined
}

export type Projection = {
  drafts: Draft[]
  calls: Map<string, ToolCall>
  finish: Set<string>
  awaitingCallId: string | undefined
  options: RestoreChatOptions
}

const toolName = (name: string): string => (name === '' ? 'tool' : name)

/** The approved user-message part as a chat part, with its optional id normalised. */
export const chatPartOf = (part: UserMessagePart): ChatPart =>
  ({
    type: part.type,
    data: part.data,
    ...(part.id === undefined ? {} : { id: part.id }),
  }) as ChatPart

export const laneVisible = (args: {
  lane: ELane | undefined
  options: RestoreChatOptions
}): boolean =>
  args.lane === undefined || args.lane === ELane.Operator || args.options.includeOtherLanes === true

const assistantDraftOf = (args: { projection: Projection; id: string }): Draft => {
  const last = args.projection.drafts.at(-1)
  if (last !== undefined && last.role === 'assistant') return last
  const draft: Draft = { id: args.id, role: 'assistant', metadata: undefined, items: [] }
  args.projection.drafts.push(draft)
  return draft
}

const callOf = (args: { projection: Projection; callId: string; toolName: string }): ToolCall => {
  const known = args.projection.calls.get(args.callId)
  if (known !== undefined) return known
  const call: ToolCall = {
    callId: args.callId,
    toolName: args.toolName,
    input: undefined,
    requested: false,
    reason: '',
    answered: false,
    denied: false,
    result: undefined,
    placed: false,
  }
  args.projection.calls.set(args.callId, call)
  return call
}

const placeCall = (args: { projection: Projection; call: ToolCall; id: string }): void => {
  if (args.call.placed) return
  args.call.placed = true
  assistantDraftOf({ projection: args.projection, id: args.id }).items.push({
    kind: 'tool',
    callId: args.call.callId,
  })
}

const metadataOf = (args: {
  current: ChatMetadata | undefined
  row: AssistantRow
}): ChatMetadata | undefined => {
  const flags: ChatMetadata = {
    ...args.current,
    ...(args.row.interrupted === true ? { interrupted: true as const } : {}),
    ...(args.row.stopped === true ? { stopped: true as const } : {}),
    ...(args.row.aborted === 'handoff' ? { handedOff: true as const } : {}),
  }
  return Object.keys(flags).length === 0 ? undefined : flags
}

const handleSaid = (args: { projection: Projection; row: SaidRow }): void => {
  const { projection, row } = args
  if (!laneVisible({ lane: row.lane, options: projection.options })) return
  const mark = eventPolicyMarkOf(row)
  const items: Item[] = []
  if (mark?.userMessage === 'summary' && mark.part !== undefined)
    items.push({ kind: 'part', part: chatPartOf(mark.part) })
  else if (row.text.trim() !== '') items.push({ kind: 'text', text: row.text })
  if (mark?.userMessage === undefined && projection.options.includeAttachments === true)
    for (const part of attachmentPartsOf(row)) items.push({ kind: 'part', part })
  projection.drafts.push({
    id: row.id,
    role: 'user',
    metadata: row.requestId === undefined ? undefined : { requestId: row.requestId },
    items,
    said: row,
    ...(mark === undefined ? {} : { mark }),
  })
}

const handleAssistant = (args: { projection: Projection; row: AssistantRow }): void => {
  const { projection, row } = args
  if (row.placeholder !== undefined) return
  const draft = assistantDraftOf({ projection, id: row.id })
  for (const part of row.parts) {
    if (part.type === 'text' && part.text !== '')
      draft.items.push({ kind: 'text', text: part.text })
    if (
      part.type === 'reasoning' &&
      part.text !== '' &&
      projection.options.includeReasoning === true
    )
      draft.items.push({ kind: 'reasoning', text: part.text })
  }
  draft.metadata = metadataOf({ current: draft.metadata, row })
}

const handleCalled = (args: { projection: Projection; row: CalledRow }): void => {
  const callId = String(args.row.callId)
  if (args.row.name === FINAL_ANSWER_TOOL_NAME) {
    args.projection.finish.add(callId)
    return
  }
  const call = callOf({
    projection: args.projection,
    callId,
    toolName: args.row.name,
  })
  call.toolName = args.row.name
  call.input = args.row.input
  call.inputMark = eventPolicyMarkOf(args.row)?.input
  placeCall({ projection: args.projection, call, id: args.row.id })
}

const handleRequested = (args: { projection: Projection; row: RequestedRow }): void => {
  const callId = String(args.row.callId)
  if (args.projection.finish.has(callId)) return
  const call = callOf({
    projection: args.projection,
    callId,
    toolName: '',
  })
  call.requested = true
  call.reason = args.row.reason
  call.answered = false
  placeCall({ projection: args.projection, call, id: args.row.id })
}

const handleAnswered = (args: { projection: Projection; row: AnsweredRow }): void => {
  callOf({
    projection: args.projection,
    callId: String(args.row.callId),
    toolName: '',
  }).answered = true
}

const handleDenied = (args: { projection: Projection; row: DeniedRow }): void => {
  const callId = String(args.row.callId)
  if (args.projection.finish.has(callId)) return
  const call = callOf({
    projection: args.projection,
    callId,
    toolName: args.row.name,
  })
  call.toolName = args.row.name
  call.denied = true
  placeCall({ projection: args.projection, call, id: args.row.id })
}

const resultOf = (row: ResultRow): ToolResult => {
  const error =
    row.error !== undefined
      ? { error: row.error.message }
      : row.interrupted === true
        ? { error: 'The tool call was interrupted.' }
        : {}
  return {
    output: row.output,
    ...(row.modelText === undefined ? {} : { modelText: row.modelText }),
    ...error,
  }
}

const withOutput = (args: { draft: Draft; output: unknown }): void => {
  args.draft.metadata = { ...args.draft.metadata, output: args.output }
}

const handleResult = (args: { projection: Projection; row: ResultRow }): void => {
  const callId = String(args.row.callId)
  if (args.projection.finish.has(callId)) {
    if (args.row.error !== undefined) return
    const draft = assistantDraftOf({ projection: args.projection, id: args.row.id })
    withOutput({ draft, output: args.row.output })
    return
  }
  const call = callOf({
    projection: args.projection,
    callId: String(args.row.callId),
    toolName: args.row.name,
  })
  call.toolName = args.row.name
  call.result = resultOf(args.row)
  call.resultMark = eventPolicyMarkOf(args.row)?.result
  placeCall({ projection: args.projection, call, id: args.row.id })
}

const handleRow = (args: { projection: Projection; row: RecordEvent }): void => {
  const row = args.row
  if (row.type === 'user-said') handleSaid({ projection: args.projection, row })
  else if (row.type === 'assistant-said') handleAssistant({ projection: args.projection, row })
  else if (row.type === 'tool-called') handleCalled({ projection: args.projection, row })
  else if (row.type === 'approval-requested') handleRequested({ projection: args.projection, row })
  else if (row.type === 'approval-answered') handleAnswered({ projection: args.projection, row })
  else if (row.type === 'tool-denied') handleDenied({ projection: args.projection, row })
  else if (row.type === 'tool-result') handleResult({ projection: args.projection, row })
}

const awaitingCallIdOf = (args: {
  calls: Map<string, ToolCall>
  status: AgentStatus
}): string | undefined => {
  if (args.status.status !== EAgentStatus.AwaitingApproval) return undefined
  const { callId } = args.status
  if (callId === undefined) return undefined
  const call = args.calls.get(callId)
  return call !== undefined && isPendingCall(call) ? call.callId : undefined
}

export const projectionOf = (args: {
  rows: readonly RecordEvent[]
  status: AgentStatus
  options: RestoreChatOptions
}): Projection => {
  const projection: Projection = {
    drafts: [],
    calls: new Map(),
    finish: new Set(),
    awaitingCallId: undefined,
    options: args.options,
  }
  for (const row of args.rows) handleRow({ projection, row })
  projection.awaitingCallId = awaitingCallIdOf({ calls: projection.calls, status: args.status })
  return projection
}

export const nameOfCall = (call: ToolCall): string => toolName(call.toolName)

export const isPendingCall = (call: ToolCall): boolean =>
  call.requested && !call.answered && !call.denied && call.result === undefined
