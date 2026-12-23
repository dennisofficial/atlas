import {
  parsePartialJson,
  type DynamicToolUIPart,
  type ProviderMetadata,
  type UIMessageChunk,
} from 'ai'

import { SdkInputError } from '../errors'
import type { FoldState, ToolMetadata, ToolPart } from './message-fold-state'

const openedToolPart = (args: {
  toolCallId: string
  toolName: string
  state: DynamicToolUIPart['state']
  input?: unknown
  providerExecuted?: boolean
  inputEncoding?: 'json' | 'text'
  title?: string
  toolMetadata?: ToolMetadata
  providerMetadata?: ProviderMetadata
}): ToolPart => ({
  type: 'dynamic-tool',
  toolName: args.toolName,
  toolCallId: args.toolCallId,
  state: args.state,
  ...(args.input === undefined ? {} : { input: args.input }),
  ...(args.providerExecuted === undefined ? {} : { providerExecuted: args.providerExecuted }),
  ...(args.inputEncoding === undefined ? {} : { inputEncoding: args.inputEncoding }),
  ...(args.title === undefined ? {} : { title: args.title }),
  ...(args.toolMetadata === undefined ? {} : { toolMetadata: args.toolMetadata }),
  ...(args.providerMetadata === undefined ? {} : { callProviderMetadata: args.providerMetadata }),
})

const toolOf = (state: FoldState, toolCallId: string): ToolPart => {
  for (let index = state.parts.length - 1; index >= 0; index -= 1) {
    const part = state.parts[index]
    if (part?.type === 'dynamic-tool' && part.toolCallId === toolCallId) return part
  }
  throw new SdkInputError(
    `a UI chunk names the tool call "${toolCallId}", and no tool part of that id was opened before it`,
  )
}

const foundTool = (state: FoldState, toolCallId: string): ToolPart | undefined =>
  state.parts.find(
    (part): part is ToolPart => part.type === 'dynamic-tool' && part.toolCallId === toolCallId,
  )

const handleInputStart = (
  state: FoldState,
  chunk: Extract<UIMessageChunk, { type: 'tool-input-start' }>,
): void => {
  if (chunk.dynamic !== true)
    throw new SdkInputError(
      `the UI chunk stream carries a static "${chunk.toolName}" tool part, and projection streams dynamic tool parts only`,
    )
  state.partial.set(chunk.toolCallId, {
    text: '',
    toolName: chunk.toolName,
    ...(chunk.inputEncoding === undefined ? {} : { inputEncoding: chunk.inputEncoding }),
  })
  state.parts.push(
    openedToolPart({
      toolCallId: chunk.toolCallId,
      toolName: chunk.toolName,
      state: 'input-streaming',
      ...(chunk.providerExecuted === undefined ? {} : { providerExecuted: chunk.providerExecuted }),
      ...(chunk.inputEncoding === undefined ? {} : { inputEncoding: chunk.inputEncoding }),
      ...(chunk.title === undefined ? {} : { title: chunk.title }),
      ...(chunk.toolMetadata === undefined ? {} : { toolMetadata: chunk.toolMetadata }),
    }),
  )
  state.written = true
}

const handleInputDelta = async (
  state: FoldState,
  chunk: Extract<UIMessageChunk, { type: 'tool-input-delta' }>,
): Promise<void> => {
  const call = state.partial.get(chunk.toolCallId)
  if (call === undefined)
    throw new SdkInputError(
      `a UI chunk continues the tool call "${chunk.toolCallId}", and no "tool-input-start" chunk opened it first`,
    )
  call.text += chunk.inputTextDelta
  const part = toolOf(state, chunk.toolCallId)
  part.input = call.inputEncoding === 'text' ? call.text : (await parsePartialJson(call.text)).value
  part.rawInput = call.text
  if (call.inputEncoding !== undefined) part.inputEncoding = call.inputEncoding
  state.written = true
}

const handleInputAvailable = (
  state: FoldState,
  chunk: Extract<UIMessageChunk, { type: 'tool-input-available' }>,
): void => {
  const existing = foundTool(state, chunk.toolCallId)
  if (existing === undefined) {
    state.parts.push(
      openedToolPart({
        toolCallId: chunk.toolCallId,
        toolName: chunk.toolName,
        state: 'input-available',
        input: chunk.input,
        ...(chunk.providerExecuted === undefined
          ? {}
          : { providerExecuted: chunk.providerExecuted }),
        ...(chunk.title === undefined ? {} : { title: chunk.title }),
        ...(chunk.toolMetadata === undefined ? {} : { toolMetadata: chunk.toolMetadata }),
        ...(chunk.providerMetadata === undefined
          ? {}
          : { providerMetadata: chunk.providerMetadata }),
      }),
    )
    state.written = true
    return
  }
  existing.state = 'input-available'
  existing.toolName = chunk.toolName
  existing.input = chunk.input
  delete existing.rawInput
  delete existing.inputEncoding
  if (chunk.providerExecuted !== undefined) existing.providerExecuted = chunk.providerExecuted
  if (chunk.title !== undefined) existing.title = chunk.title
  if (chunk.toolMetadata !== undefined) existing.toolMetadata = chunk.toolMetadata
  if (chunk.providerMetadata !== undefined) existing.callProviderMetadata = chunk.providerMetadata
  state.written = true
}

const handleApprovalRequest = (
  state: FoldState,
  chunk: Extract<UIMessageChunk, { type: 'tool-approval-request' }>,
): void => {
  const part = toolOf(state, chunk.toolCallId)
  part.state = 'approval-requested'
  part.approval = {
    id: chunk.approvalId,
    ...(chunk.reason == null ? {} : { requestReason: chunk.reason }),
  }
  state.written = true
}

const handleOutput = (
  state: FoldState,
  chunk: Extract<
    UIMessageChunk,
    { type: 'tool-output-available' | 'tool-output-error' | 'tool-output-denied' }
  >,
): void => {
  const part = toolOf(state, chunk.toolCallId)
  if (chunk.type === 'tool-output-denied') {
    part.state = 'output-denied'
    state.written = true
    return
  }
  const failed = chunk.type === 'tool-output-error'
  part.state = failed ? 'output-error' : 'output-available'
  delete part.rawInput
  if (chunk.type === 'tool-output-error') part.errorText = chunk.errorText
  else {
    part.output = chunk.output
    if (chunk.preliminary !== undefined) part.preliminary = chunk.preliminary
  }
  if (chunk.providerExecuted !== undefined) part.providerExecuted = chunk.providerExecuted
  if (chunk.toolMetadata !== undefined) part.toolMetadata = chunk.toolMetadata
  if (chunk.providerMetadata !== undefined) part.resultProviderMetadata = chunk.providerMetadata
  state.written = true
}

/** Fold one tool chunk into its part, or answer `false` for a chunk that is not a tool chunk. */
export const handleToolChunk = async (
  state: FoldState,
  chunk: UIMessageChunk,
): Promise<boolean> => {
  if (chunk.type === 'tool-input-start') {
    handleInputStart(state, chunk)
    return true
  }
  if (chunk.type === 'tool-input-delta') {
    await handleInputDelta(state, chunk)
    return true
  }
  if (chunk.type === 'tool-input-available') {
    handleInputAvailable(state, chunk)
    return true
  }
  if (chunk.type === 'tool-approval-request') {
    handleApprovalRequest(state, chunk)
    return true
  }
  if (
    chunk.type === 'tool-output-available' ||
    chunk.type === 'tool-output-error' ||
    chunk.type === 'tool-output-denied'
  ) {
    handleOutput(state, chunk)
    return true
  }
  return false
}
