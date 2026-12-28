import type { UIMessageChunk } from 'ai'

import { closeMessage, takeStreamed, type LiveState } from './live-state'
import {
  blockChunks,
  inputForPolicy,
  policyUserMessageChunkOf,
  redactedText,
  redactOf,
  shownErrorOf,
  shownOutputOf,
  toolChunks,
  type StoredRow,
  type UiStreamOptions,
} from './ui-chunks'
import { eventPolicyMarkOf, type EventPolicyField } from '../event-policy-types'
import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import { laneVisible } from './chat-rows'
import { redactValue } from '../redact'
import { redactedUserMessageOf, userMessageChunkOf, userMessageOf } from './user-messages'

const ensureCall = (args: {
  state: LiveState
  callId: string
  name: string
  input: unknown
  options: UiStreamOptions
  mark?: EventPolicyField | undefined
}): UIMessageChunk[] => {
  if (args.state.opened.has(args.callId)) return []
  args.state.opened.add(args.callId)
  args.state.calls.add(args.callId)
  return toolChunks({
    callId: args.callId,
    toolName: args.name,
    input: inputForPolicy({
      policy: args.options.includeToolInputs,
      callId: args.callId,
      toolName: args.name,
      input: args.input,
      mark: args.mark,
    }),
    state: 'input-available',
    redact: redactOf(args.options.redact),
  })
}

/** Forget a settled call. An open one keeps its input, for a result that lands in a later message. */
const settle = (args: { state: LiveState; callId: string; options: UiStreamOptions }): void => {
  if (args.options.messagePer === 'step') args.state.known.delete(args.callId)
}

const userChunks = (args: {
  state: LiveState
  row: Extract<StoredRow, { type: 'user-said' }>
  options: UiStreamOptions
}): UIMessageChunk[] => {
  const closed = closeMessage(args.state)
  if (!laneVisible({ lane: args.row.lane, options: args.options })) return closed
  const mark = eventPolicyMarkOf(args.row)
  if (mark?.userMessage !== undefined) {
    const approved = policyUserMessageChunkOf(mark)
    if (approved !== undefined) args.state.pending.push(approved)
    return closed
  }
  const message = redactedUserMessageOf({
    message: userMessageOf({ row: args.row }),
    redact: redactOf(args.options.redact),
  })
  const chunk = userMessageChunkOf({ policy: args.options.includeUserMessages, message })
  if (chunk !== undefined) args.state.pending.push(chunk)
  return closed
}

const drawnSuffixOf = (args: {
  state: LiveState
  id: string
  kind: 'text' | 'reasoning'
  text: string
  redact: ReturnType<typeof redactOf>
}): UIMessageChunk[] | undefined => {
  const suffix = takeStreamed(args.state, args.kind, args.text)
  if (suffix === undefined) return undefined
  if (suffix === '') return []
  const text = redactedText({ redact: args.redact, kind: args.kind, text: suffix })
  const block = args.state.block
  if (block !== undefined && block.kind === args.kind) {
    return [
      {
        type: args.kind === 'text' ? 'text-delta' : 'reasoning-delta',
        id: block.id,
        delta: text,
      },
    ]
  }
  return blockChunks({ id: args.id, kind: args.kind, text, redact: args.redact })
}

const partsOfRow = (args: {
  state: LiveState
  row: Extract<StoredRow, { type: 'assistant-said' }>
  redact: ReturnType<typeof redactOf>
  includeReasoning: boolean
}): UIMessageChunk[] => {
  const chunks: UIMessageChunk[] = []
  for (const [index, part] of args.row.parts.entries()) {
    if (part.type !== 'text' && part.type !== 'reasoning') continue
    if (part.type === 'reasoning' && !args.includeReasoning) continue
    const id = `row-${String(args.row.seq)}-${index}`
    const drawn = drawnSuffixOf({
      state: args.state,
      id,
      kind: part.type,
      text: part.text,
      redact: args.redact,
    })
    if (drawn !== undefined) {
      chunks.push(...drawn)
      continue
    }
    chunks.push(
      ...blockChunks({
        id,
        kind: part.type,
        text: part.text,
        redact: args.redact,
      }),
    )
  }
  return chunks
}

export const handleRow = (args: {
  state: LiveState
  row: StoredRow
  options: UiStreamOptions
}): UIMessageChunk[] => {
  const { state, row, options } = args
  const redact = redactOf(options.redact)
  if (row.type === 'user-said') return userChunks({ state, row, options })
  if (row.type === 'tool-called') {
    const callId = String(row.callId)
    if (row.name === FINAL_ANSWER_TOOL_NAME) {
      state.finish.add(callId)
      return []
    }
    state.known.set(callId, { name: row.name, input: row.input })
    return ensureCall({
      state,
      callId,
      name: row.name,
      input: row.input,
      options,
      mark: eventPolicyMarkOf(row)?.input,
    })
  }
  if (state.finish.has(String('callId' in row ? row.callId : ''))) {
    if (row.type !== 'tool-result' || row.error !== undefined) return []
    return [
      {
        type: 'message-metadata',
        messageMetadata: {
          output: redactValue({
            redact,
            value: row.output,
            kind: 'tool-output',
            toolName: FINAL_ANSWER_TOOL_NAME,
          }),
        },
      },
    ]
  }
  if (row.type === 'approval-requested') {
    const callId = String(row.callId)
    const known = state.known.get(callId)
    state.calls.add(callId)
    state.opened.add(callId)
    return toolChunks({
      callId,
      toolName: known?.name ?? 'tool',
      input: known?.input,
      state: 'approval-requested',
      redact,
      approval: { id: callId, requestReason: row.reason },
    })
  }
  if (row.type === 'tool-denied') {
    const callId = String(row.callId)
    const known = state.known.get(callId)
    const call = ensureCall({ state, callId, name: row.name, input: known?.input, options })
    settle({ state, callId, options })
    return [...call, { type: 'tool-output-denied', toolCallId: callId }]
  }
  if (row.type === 'tool-result') {
    const callId = String(row.callId)
    const known = state.known.get(callId)
    const call = ensureCall({ state, callId, name: row.name, input: known?.input, options })
    settle({ state, callId, options })
    if (row.error !== undefined) {
      const errorText = shownErrorOf({
        policy: options.includeToolResults,
        callId,
        toolName: row.name,
        error: row.error.message,
        redact,
        mark: eventPolicyMarkOf(row)?.result,
      })
      return [...call, { type: 'tool-output-error', toolCallId: callId, errorText }]
    }
    const shown = shownOutputOf({
      policy: options.includeToolResults,
      callId,
      toolName: row.name,
      output: row.output,
      modelText: row.modelText,
      redact,
      mark: eventPolicyMarkOf(row)?.result,
    })
    if (!shown.shown) return call
    return [...call, { type: 'tool-output-available', toolCallId: callId, output: shown.output }]
  }
  if (row.type !== 'assistant-said' || row.placeholder !== undefined) return []
  const chunks: UIMessageChunk[] = []
  chunks.push(
    ...partsOfRow({
      state,
      row,
      redact,
      includeReasoning: options.includeReasoning === true,
    }),
  )
  const metadata = {
    ...(row.interrupted === true ? { interrupted: true as const } : {}),
    ...(row.stopped === true ? { stopped: true as const } : {}),
    ...(row.aborted === 'handoff' ? { handedOff: true as const } : {}),
  }
  if (Object.keys(metadata).length > 0)
    chunks.push({ type: 'message-metadata', messageMetadata: metadata })
  return chunks
}

export { runIdOfRow } from './step-tracker'
