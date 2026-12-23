import type { RecordEvent } from '@dltech/atlas-core'

import type { AgentStatus } from '../lifecycle'
import type { EventPolicyMark } from '../event-policy-types'
import type { ChatMessage, ChatPart, RestoreChatOptions, RestoredApproval } from './chat-types'
import type { UiStreamOptions } from './ui-chunks'
import {
  isPendingCall,
  nameOfCall,
  projectionOf,
  type Draft,
  type Item,
  type Projection,
  type ToolCall,
} from './chat-rows'
import { inputForPolicy } from './ui-chunks'
import { userMessageOf, type StreamedUserMessage } from './user-messages'

const WITHHELD = Symbol('withheld')

const FAILED_TOOL_TEXT = 'The tool call failed.'

const resultRowOf = (args: { call: ToolCall; error: string }) => ({
  callId: args.call.callId,
  toolName: args.call.toolName,
  output: args.call.result?.output,
  error: args.error,
})

const shownOutputOf = (args: {
  policy: RestoreChatOptions['includeToolResults']
  call: ToolCall
}) => {
  const result = args.call.result
  const policy = args.policy
  if (result === undefined) return WITHHELD
  if (args.call.resultMark === 'withheld') return WITHHELD
  if (args.call.resultMark === 'summary') return result.output
  if (policy === undefined || policy === false) return WITHHELD
  if (policy === true) return result.output ?? result.modelText ?? null
  const shown = policy({
    callId: args.call.callId,
    toolName: args.call.toolName,
    output: result.output,
    ...(result.modelText === undefined ? {} : { modelText: result.modelText }),
  })
  return shown === undefined ? WITHHELD : shown
}

const shownErrorOf = (args: {
  policy: RestoreChatOptions['includeToolResults']
  call: ToolCall
  error: string
}): string => {
  if (args.call.resultMark !== undefined) return args.error
  const policy = args.policy
  if (policy === undefined || policy === false) return FAILED_TOOL_TEXT
  if (policy === true) return args.error
  const shown = policy(resultRowOf({ call: args.call, error: args.error }))
  return typeof shown === 'string' ? shown : FAILED_TOOL_TEXT
}

const inputOf = (args: { projection: Projection; call: ToolCall }): unknown => {
  if (args.call.inputMark === 'withheld') return undefined
  if (args.call.inputMark === 'summary') return args.call.input
  if (args.call.callId === args.projection.awaitingCallId) return args.call.input
  return inputForPolicy({
    policy: args.projection.options.includeToolInputs,
    callId: args.call.callId,
    toolName: nameOfCall(args.call),
    input: args.call.input,
  })
}

const partOfCall = (args: { projection: Projection; call: ToolCall }): ChatPart => {
  const call = args.call
  const base = {
    type: 'dynamic-tool' as const,
    toolCallId: call.callId,
    toolName: nameOfCall(call),
    input: inputOf({ projection: args.projection, call }),
  }
  if (call.denied)
    return { ...base, state: 'output-denied', approval: { id: call.callId, approved: false } }
  if (call.result?.error !== undefined)
    return {
      ...base,
      state: 'output-error',
      errorText: shownErrorOf({
        policy: args.projection.options.includeToolResults,
        call,
        error: call.result.error,
      }),
    }
  const shown = shownOutputOf({ policy: args.projection.options.includeToolResults, call })
  if (shown !== WITHHELD) return { ...base, state: 'output-available', output: shown }
  if (call.callId === args.projection.awaitingCallId)
    return {
      ...base,
      state: 'approval-requested',
      approval: { id: call.callId, ...(call.reason === '' ? {} : { requestReason: call.reason }) },
    }
  return { ...base, state: 'input-available' }
}

const partOfItem = (args: { projection: Projection; item: Item }): ChatPart | undefined => {
  const item = args.item
  if (item.kind === 'text') return { type: 'text', text: item.text, state: 'done' }
  if (item.kind === 'reasoning') return { type: 'reasoning', text: item.text, state: 'done' }
  if (item.kind === 'part') return item.part
  const call = args.projection.calls.get(item.callId)
  return call === undefined ? undefined : partOfCall({ projection: args.projection, call })
}

const messageOf = (args: { projection: Projection; draft: Draft }): ChatMessage | undefined => {
  const parts: ChatPart[] = []
  let approval: ChatPart | undefined
  for (const item of args.draft.items) {
    const part = partOfItem({ projection: args.projection, item })
    if (part?.type === 'dynamic-tool' && part.state === 'approval-requested') approval = part
    else if (part !== undefined) parts.push(part)
  }
  if (approval) {
    if (parts.some((part) => part.type === 'dynamic-tool')) parts.push({ type: 'step-start' })
    parts.push(approval)
  }
  if (parts.length === 0 && args.draft.metadata === undefined) return undefined
  return {
    id: args.draft.id,
    role: args.draft.role,
    parts,
    ...(args.draft.metadata === undefined ? {} : { metadata: args.draft.metadata }),
  }
}

const pendingApprovalOf = (projection: Projection): RestoredApproval | undefined => {
  if (projection.awaitingCallId === undefined) return undefined
  const call = projection.calls.get(projection.awaitingCallId)
  if (call === undefined || !isPendingCall(call)) return undefined
  return {
    callId: call.callId,
    toolName: nameOfCall(call),
    input: call.input,
    reason: call.reason,
  }
}

export type ChatEntry =
  | { kind: 'user'; message: StreamedUserMessage; mark?: EventPolicyMark | undefined }
  | { kind: 'assistant'; message: ChatMessage }

export const projectChat = (args: {
  rows: readonly RecordEvent[]
  status: AgentStatus
  options: UiStreamOptions
}): {
  messages: ChatMessage[]
  entries: ChatEntry[]
  pendingApproval: RestoredApproval | undefined
} => {
  const projection = projectionOf({ rows: args.rows, status: args.status, options: args.options })
  const messages: ChatMessage[] = []
  const entries: ChatEntry[] = []
  for (const draft of projection.drafts) {
    const message = messageOf({ projection, draft })
    if (message !== undefined) messages.push(message)
    if (draft.role === 'user') {
      if (draft.said !== undefined)
        entries.push({
          kind: 'user',
          message: userMessageOf({ row: draft.said }),
          ...(draft.mark === undefined ? {} : { mark: draft.mark }),
        })
    } else if (message !== undefined) entries.push({ kind: 'assistant', message })
  }
  return { messages, entries, pendingApproval: pendingApprovalOf(projection) }
}
