import type { RecordEvent } from '@dltech/atlas-core'

import { eventPolicyMarkOf } from '../event-policy-types'
import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import { assistantDraftOf, draftIdOf, lastDraftOfRun } from './chat-steps'
import { runIdOfRow } from './step-tracker'
import type { Draft, Projection, ToolCall, ToolResult } from './chat-rows-types'

type CalledRow = Extract<RecordEvent, { type: 'tool-called' }>
type DeniedRow = Extract<RecordEvent, { type: 'tool-denied' }>
type RequestedRow = Extract<RecordEvent, { type: 'approval-requested' }>
type AnsweredRow = Extract<RecordEvent, { type: 'approval-answered' }>
type ResultRow = Extract<RecordEvent, { type: 'tool-result' }>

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

const placeCall = (args: { projection: Projection; call: ToolCall; row: RecordEvent }): void => {
  if (args.call.placed) return
  args.call.placed = true
  const draft = assistantDraftOf({
    projection: args.projection,
    id: draftIdOf({ projection: args.projection, row: args.row }),
    runId: runIdOfRow(args.row),
  })
  draft.items.push({ kind: 'tool', callId: args.call.callId })
}

export const handleCalled = (args: { projection: Projection; row: CalledRow }): void => {
  const callId = String(args.row.callId)
  if (args.row.name === FINAL_ANSWER_TOOL_NAME) {
    args.projection.finish.add(callId)
    return
  }
  const call = callOf({ projection: args.projection, callId, toolName: args.row.name })
  call.toolName = args.row.name
  call.input = args.row.input
  call.inputMark = eventPolicyMarkOf(args.row)?.input
  placeCall({ projection: args.projection, call, row: args.row })
}

export const handleRequested = (args: { projection: Projection; row: RequestedRow }): void => {
  const callId = String(args.row.callId)
  if (args.projection.finish.has(callId)) return
  const call = callOf({ projection: args.projection, callId, toolName: '' })
  call.requested = true
  call.reason = args.row.reason
  call.answered = false
  placeCall({ projection: args.projection, call, row: args.row })
}

export const handleAnswered = (args: { projection: Projection; row: AnsweredRow }): void => {
  callOf({
    projection: args.projection,
    callId: String(args.row.callId),
    toolName: '',
  }).answered = true
}

export const handleDenied = (args: { projection: Projection; row: DeniedRow }): void => {
  const callId = String(args.row.callId)
  if (args.projection.finish.has(callId)) return
  const call = callOf({ projection: args.projection, callId, toolName: args.row.name })
  call.toolName = args.row.name
  call.denied = true
  placeCall({ projection: args.projection, call, row: args.row })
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

export const handleResult = (args: { projection: Projection; row: ResultRow }): void => {
  const callId = String(args.row.callId)
  if (args.projection.finish.has(callId)) {
    if (args.row.error !== undefined) return
    const runId = runIdOfRow(args.row)
    const draft =
      lastDraftOfRun({ projection: args.projection, runId }) ??
      assistantDraftOf({
        projection: args.projection,
        id: draftIdOf({ projection: args.projection, row: args.row }),
        runId,
      })
    withOutput({ draft, output: args.row.output })
    return
  }
  const call = callOf({ projection: args.projection, callId, toolName: args.row.name })
  call.toolName = args.row.name
  call.result = resultOf(args.row)
  call.resultMark = eventPolicyMarkOf(args.row)?.result
  placeCall({ projection: args.projection, call, row: args.row })
}
