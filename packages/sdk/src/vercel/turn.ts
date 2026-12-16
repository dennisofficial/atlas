import type {
  LanguageModelV4FinishReason,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from '@ai-sdk/provider'
import { ETurnStatus } from '@dltech/atlas-agent'
import {
  EFinishReason,
  type CallId,
  type Chunk,
  type Event,
  type JsonValue,
  type ModelUsage,
  type RecordEvent,
} from '@dltech/atlas-core'

import { SdkUnsupportedError } from '../errors'
import type { AgentEvent } from '../events'
import type { Agent } from '../types'
import type { ApprovalResponse, ApprovalResponses, VercelCallInput } from './input'

export type TurnSink = (part: LanguageModelV4StreamPart) => void

export type TurnResult = { finishReason: LanguageModelV4FinishReason; usage: LanguageModelV4Usage }

const idOf = (callId: CallId | string): string => String(callId)

const unifiedOf = (reason: EFinishReason): LanguageModelV4FinishReason['unified'] => {
  if (reason === EFinishReason.Length) return 'length'
  if (reason === EFinishReason.ContentFilter) return 'content-filter'
  if (reason === EFinishReason.Error) return 'error'
  if (reason === EFinishReason.Other) return 'other'
  return 'stop'
}

const usageOf = (usage: ModelUsage | undefined): LanguageModelV4Usage => ({
  inputTokens: {
    total: usage?.inputTokens,
    noCache: usage?.inputTokens,
    cacheRead: usage?.cacheReadTokens,
    cacheWrite: usage?.cacheWriteTokens,
  },
  outputTokens: { total: usage?.outputTokens, text: usage?.outputTokens, reasoning: undefined },
})

const jsonOf = (value: unknown): NonNullable<JsonValue> => {
  const parsed = JSON.parse(JSON.stringify(value ?? null)) as JsonValue
  return parsed === null ? '' : parsed
}

const resultOf = (row: Extract<Event, { type: 'tool-result' }>) => ({
  type: 'tool-result' as const,
  toolCallId: idOf(row.callId),
  toolName: row.name,
  result: jsonOf(row.output ?? row.modelText ?? row.error?.message ?? null),
  ...(row.error === undefined && row.interrupted !== true ? {} : { isError: true }),
  dynamic: true,
})

const deniedOf = (row: Extract<Event, { type: 'tool-denied' }>) => ({
  type: 'tool-result' as const,
  toolCallId: idOf(row.callId),
  toolName: row.name,
  result: jsonOf({ message: row.reason }),
  isError: true,
  dynamic: true,
})

const partOfChunk = (chunk: Chunk): LanguageModelV4StreamPart | undefined => {
  if (chunk.type === 'text-start') return { type: 'text-start', id: chunk.id }
  if (chunk.type === 'text-delta') return { type: 'text-delta', id: chunk.id, delta: chunk.text }
  if (chunk.type === 'text-end') return { type: 'text-end', id: chunk.id }
  if (chunk.type === 'reasoning-start') return { type: 'reasoning-start', id: chunk.id }
  if (chunk.type === 'reasoning-delta')
    return { type: 'reasoning-delta', id: chunk.id, delta: chunk.text }
  if (chunk.type === 'reasoning-end') return { type: 'reasoning-end', id: chunk.id }
  if (chunk.type === 'tool-input-start')
    return {
      type: 'tool-input-start',
      id: idOf(chunk.callId),
      toolName: chunk.name,
      providerExecuted: true,
      dynamic: true,
    }
  if (chunk.type === 'tool-input-delta')
    return { type: 'tool-input-delta', id: idOf(chunk.callId), delta: chunk.text }
  if (chunk.type === 'tool-input-end') return { type: 'tool-input-end', id: idOf(chunk.callId) }
  return undefined
}

const callOfChunk = (chunk: Chunk): LanguageModelV4StreamPart | undefined => {
  if (chunk.type !== 'tool-call') return undefined
  return {
    type: 'tool-call',
    toolCallId: idOf(chunk.callId),
    toolName: chunk.name,
    input: JSON.stringify(chunk.input ?? {}),
    providerExecuted: true,
    dynamic: true,
  }
}

type TurnParts = {
  emit: TurnSink
  known: Map<string, { name: string; input?: unknown }>
  called: Set<string>
  asked: Set<string>
}

const emitToolCall = (
  parts: TurnParts,
  args: { callId: string; name: string; input?: unknown },
): void => {
  if (parts.called.has(args.callId)) return
  parts.called.add(args.callId)
  const known = parts.known.get(args.callId)
  const input = args.input ?? known?.input
  parts.known.set(args.callId, { name: args.name, input })
  parts.emit({
    type: 'tool-call',
    toolCallId: args.callId,
    toolName: args.name,
    input: JSON.stringify(input ?? {}),
    providerExecuted: true,
    dynamic: true,
  })
}

const emitEvent = (parts: TurnParts, event: AgentEvent): void => {
  if (event.type !== 'event') return
  const row = event.event
  if (row.type === 'tool-called') {
    parts.known.set(idOf(row.callId), { name: row.name, input: row.input })
    emitToolCall(parts, { callId: idOf(row.callId), name: row.name, input: row.input })
    return
  }
  if (row.type === 'tool-result') {
    emitToolCall(parts, { callId: idOf(row.callId), name: row.name })
    parts.emit(resultOf(row))
    return
  }
  if (row.type === 'tool-denied') {
    emitToolCall(parts, { callId: idOf(row.callId), name: row.name })
    parts.emit(deniedOf(row))
    return
  }
  if (row.type === 'approval-requested') emitApproval(parts, idOf(row.callId))
}

const emitApproval = (parts: TurnParts, callId: string): void => {
  const known = parts.known.get(callId)
  emitToolCall(parts, { callId, name: known?.name ?? 'tool', input: known?.input })
  if (parts.asked.has(callId)) return
  parts.asked.add(callId)
  parts.emit({ type: 'tool-approval-request', approvalId: callId, toolCallId: callId })
}

const historyOf = async (agent: Agent): Promise<readonly RecordEvent[]> => {
  try {
    return await agent.history()
  } catch {
    return []
  }
}

const knownOf = (events: readonly RecordEvent[]): TurnParts['known'] => {
  const known: TurnParts['known'] = new Map()
  for (const event of events)
    if (event.type === 'tool-called')
      known.set(idOf(event.callId), { name: event.name, input: event.input })
  return known
}

const awaitingOf = (events: readonly RecordEvent[]): Set<string> => {
  const awaiting = new Set<string>()
  for (const event of events) {
    if (!('callId' in event) || event.callId === undefined) continue
    const callId = idOf(event.callId)
    if (event.type === 'approval-requested') awaiting.add(callId)
    else if (event.type === 'approval-answered' || event.type === 'tool-called')
      awaiting.delete(callId)
  }
  return awaiting
}

const answerOf = (answers: ApprovalResponses, awaiting: Set<string>): ApprovalResponse => {
  const live = answers.filter((answer) => awaiting.has(answer.callId))
  if (live.length > 1)
    throw new SdkUnsupportedError('more than one tool approval response in one message')
  const [answer] = live
  return answer ?? answers[answers.length - 1] ?? answers[0]
}

export const runAtlasTurn = async (args: {
  agent: Agent
  call: VercelCallInput
  signal?: AbortSignal | undefined
  emit: TurnSink
}): Promise<TurnResult> => {
  let reason: EFinishReason = EFinishReason.Stop
  let usage: ModelUsage | undefined
  let failure: Error | undefined
  let failed = false
  let streamedText = false
  const fail = (error: Error): void => {
    failure = error
    if (failed) return
    failed = true
    args.emit({ type: 'error', error })
  }
  args.emit({ type: 'stream-start', warnings: [] })
  const history = await historyOf(args.agent)
  args.signal?.throwIfAborted()
  const parts: TurnParts = {
    emit: args.emit,
    known: knownOf(history),
    called: new Set(),
    asked: new Set(),
  }
  const onAbort = (): void => args.agent.interrupt()
  args.signal?.addEventListener('abort', onAbort)
  const unsubscribe = [
    args.agent.on('chunk', (event) => {
      if (event.chunk.type === 'finish') {
        reason = event.chunk.reason
        usage = event.chunk.usage
        return
      }
      if (event.chunk.type === 'error') {
        fail(new Error(event.chunk.message))
        return
      }
      if (event.chunk.type === 'text-delta') streamedText = true
      const call = callOfChunk(event.chunk)
      if (call !== undefined && call.type === 'tool-call') {
        parts.called.add(call.toolCallId)
        parts.known.set(call.toolCallId, {
          name: call.toolName,
          input: parts.known.get(call.toolCallId)?.input,
        })
        args.emit(call)
        return
      }
      if (event.chunk.type === 'tool-input-start') {
        parts.known.set(idOf(event.chunk.callId), {
          name: event.chunk.name,
          input: parts.known.get(idOf(event.chunk.callId))?.input,
        })
        args.emit({
          type: 'tool-input-start',
          id: idOf(event.chunk.callId),
          toolName: event.chunk.name,
          providerExecuted: true,
          dynamic: true,
        })
        return
      }
      const part = partOfChunk(event.chunk)
      if (part !== undefined) args.emit(part)
    }),
    args.agent.on('event', (event) => emitEvent(parts, event)),
  ]

  const call = args.call
  let outcome: Awaited<ReturnType<Agent['send']>>
  try {
    outcome =
      call.kind === 'approval'
        ? await args.agent.respondToApproval(answerOf(call.answers, awaitingOf(history)))
        : await args.agent.send(call.text)
  } finally {
    args.signal?.removeEventListener('abort', onAbort)
    for (const stop of unsubscribe) stop()
  }
  if (failure === undefined && outcome.status === ETurnStatus.Failed)
    fail(new Error(outcome.message))
  if (failure !== undefined)
    return { finishReason: { unified: 'error', raw: reason }, usage: usageOf(usage) }
  if (outcome.status === ETurnStatus.Paused) {
    const callId = String(outcome.callId)
    if (!parts.asked.has(callId)) emitApproval(parts, callId)
    return { finishReason: { unified: 'stop', raw: 'stop' }, usage: usageOf(usage) }
  }
  if (outcome.status === ETurnStatus.Interrupted || outcome.status === ETurnStatus.HandoffPaused)
    return { finishReason: { unified: 'interrupted', raw: reason }, usage: usageOf(usage) }
  if (!streamedText && typeof outcome.text === 'string' && outcome.text.length > 0) {
    const id = 'atlas-text'
    args.emit({ type: 'text-start', id })
    args.emit({ type: 'text-delta', id, delta: outcome.text })
    args.emit({ type: 'text-end', id })
  }
  return { finishReason: { unified: unifiedOf(reason), raw: reason }, usage: usageOf(usage) }
}
