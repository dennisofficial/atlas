import { ELane, type RecordEvent } from '@dltech/atlas-core'

import { eventPolicyMarkOf } from '../event-policy-types'
import { EAgentStatus, type AgentStatus } from '../lifecycle'
import { advanceStep, emptyStepTracker, isStepRow, runIdOfRow } from './step-tracker'
import type { ChatMetadata, ChatPart, RestoreChatOptions } from './chat-types'
import { attachmentPartsOf } from './chat-attachments'
import type { UserMessagePart } from './user-messages'
import { assistantDraftOf, draftIdOf, handleTurnEnded, withUsage } from './chat-steps'
import {
  handleAnswered,
  handleCalled,
  handleDenied,
  handleRequested,
  handleResult,
} from './chat-tools-rows'
import type { Item, Projection, ToolCall } from './chat-rows-types'
import type { UiStreamOptions } from './ui-chunks'

export type {
  Draft,
  Item,
  Projection,
  SaidRow,
  ToolCall,
  ToolResult,
} from './chat-rows-types'

type AssistantRow = Extract<RecordEvent, { type: 'assistant-said' }>
type SaidRow = Extract<RecordEvent, { type: 'user-said' }>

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
  const draft = assistantDraftOf({
    projection,
    id: draftIdOf({ projection, row }),
    runId: runIdOfRow(row),
  })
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

const handleRow = (args: { projection: Projection; row: RecordEvent }): void => {
  const row = args.row
  if (args.projection.options.messagePer === 'step' && isStepRow(row))
    advanceStep({ steps: args.projection.steps, row })
  if (row.type === 'run-failed' || row.type === 'turn-failed') {
    args.projection.failures.set(
      runIdOfRow(row),
      row.type === 'run-failed' ? row.failure.message : row.message,
    )
    return
  }
  if (row.type === 'turn-ended') {
    handleTurnEnded({ projection: args.projection, row })
    return
  }
  if (row.type === 'user-said') handleSaid({ projection: args.projection, row })
  else if (row.type === 'assistant-said') handleAssistant({ projection: args.projection, row })
  else if (row.type === 'tool-called') handleCalled({ projection: args.projection, row })
  else if (row.type === 'approval-requested') handleRequested({ projection: args.projection, row })
  else if (row.type === 'approval-answered') handleAnswered({ projection: args.projection, row })
  else if (row.type === 'tool-denied') handleDenied({ projection: args.projection, row })
  else if (row.type === 'tool-result') handleResult({ projection: args.projection, row })
  if (row.type === 'assistant-said' || row.type === 'tool-called')
    withUsage({ projection: args.projection, row })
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
  options: UiStreamOptions
}): Projection => {
  const projection: Projection = {
    drafts: [],
    calls: new Map(),
    finish: new Set(),
    awaitingCallId: undefined,
    options: args.options,
    steps: emptyStepTracker(),
    failures: new Map(),
  }
  for (const row of args.rows) handleRow({ projection, row })
  projection.awaitingCallId = awaitingCallIdOf({ calls: projection.calls, status: args.status })
  return projection
}

export const nameOfCall = (call: ToolCall): string => toolName(call.toolName)

export const isPendingCall = (call: ToolCall): boolean =>
  call.requested && !call.answered && !call.denied && call.result === undefined
