import type {
  LanguageModelV4FinishReason,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from '@ai-sdk/provider'
import { ETurnStatus } from '@dltech/atlas-agent'
import { EFinishReason, type ModelUsage, type RecordEvent } from '@dltech/atlas-core'

import { SdkUnsupportedError } from '../errors'
import type { AgentEvent } from '../events'
import { type Redact, noRedaction } from '../redact'
import { redactStreamOf } from '../redact-stream'
import type { Agent } from '../types'
import { callOfChunk, idOf, partOfChunk } from './chunk-parts'
import type { ApprovalResponse, ApprovalResponses, VercelCallInput } from './input'
import { toolDeniedOf, toolResultOf, TurnReadings, vercelUsageOf } from './turn-result'

export type TurnSink = (part: LanguageModelV4StreamPart) => void

export type AtlasTurnOutcome<T = unknown> = Awaited<ReturnType<Agent<T>['send']>>

export type TurnSettled<T = unknown> =
  | {
      ok: true
      outcome: AtlasTurnOutcome<T>
      finishReason: LanguageModelV4FinishReason
      usage: LanguageModelV4Usage
    }
  | {
      ok: false
      error: Error
      finishReason: LanguageModelV4FinishReason
      usage: LanguageModelV4Usage
    }

const unifiedOf = (reason: EFinishReason): LanguageModelV4FinishReason['unified'] => {
  if (reason === EFinishReason.Length) return 'length'
  if (reason === EFinishReason.ContentFilter) return 'content-filter'
  if (reason === EFinishReason.Error) return 'error'
  if (reason === EFinishReason.Other) return 'other'
  return 'stop'
}

const parsedInput = (input: string): unknown => {
  try {
    return JSON.parse(input) as unknown
  } catch {
    return input
  }
}

const redactedPartOf = (args: {
  part: LanguageModelV4StreamPart
  redact: Redact
  stream: ReturnType<typeof redactStreamOf>
  names: Map<string, string>
}): LanguageModelV4StreamPart[] => {
  const part = args.part
  const redact = args.redact
  if (part.type === 'text-delta' || part.type === 'reasoning-delta') {
    const kind = part.type === 'text-delta' ? 'text' : 'reasoning'
    const text = args.stream.push({ key: `${kind}:${part.id}`, kind, text: part.delta })
    return text === '' ? [] : [{ ...part, delta: text }]
  }
  if (part.type === 'text-end' || part.type === 'reasoning-end') {
    const kind = part.type === 'text-end' ? 'text' : 'reasoning'
    const held = args.stream.flush(`${kind}:${part.id}`)
    const delta: LanguageModelV4StreamPart[] =
      held === ''
        ? []
        : [
            {
              type: part.type === 'text-end' ? 'text-delta' : 'reasoning-delta',
              id: part.id,
              delta: held,
            },
          ]
    return [...delta, part]
  }
  if (part.type === 'tool-input-start') {
    args.names.set(part.id, part.toolName)
    return [part]
  }
  if (part.type === 'tool-input-delta') {
    const text = args.stream.push({
      key: `input:${part.id}`,
      kind: 'tool-input',
      text: part.delta,
      toolName: args.names.get(part.id),
    })
    return text === '' ? [] : [{ ...part, delta: text }]
  }
  if (part.type === 'tool-input-end') {
    const held = args.stream.flush(`input:${part.id}`)
    const delta: LanguageModelV4StreamPart[] =
      held === '' ? [] : [{ type: 'tool-input-delta', id: part.id, delta: held }]
    return [...delta, part]
  }
  if (part.type === 'tool-call')
    return [
      {
        ...part,
        input: JSON.stringify(
          redact(parsedInput(part.input), { kind: 'tool-input', toolName: part.toolName }) ?? {},
        ),
      },
    ]
  if (part.type === 'tool-result') {
    const redacted = redact(part.result, { kind: 'tool-output', toolName: part.toolName })
    return [{ ...part, result: JSON.parse(JSON.stringify(redacted ?? null)) as typeof part.result }]
  }
  if (part.type === 'error')
    return [
      {
        ...part,
        error: new Error(
          String(
            redact(part.error instanceof Error ? part.error.message : String(part.error), {
              kind: 'text',
            }),
          ),
        ),
      },
    ]
  return [part]
}

const redactingEmit = (args: {
  emit: TurnSink
  redact: Redact
}): ((part: LanguageModelV4StreamPart) => void) => {
  if (args.redact === noRedaction) return (part) => args.emit(part)
  const stream = redactStreamOf(args.redact)
  const names = new Map<string, string>()
  return (part) => {
    for (const next of redactedPartOf({ part, redact: args.redact, stream, names })) args.emit(next)
  }
}

type TurnParts = {
  emit: TurnSink
  known: Map<string, { name: string; input?: unknown; restored?: boolean }>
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
    ...(known?.restored ? { providerMetadata: { atlas: { replay: true } } } : {}),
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
    parts.emit(toolResultOf(row))
    return
  }
  if (row.type === 'tool-denied') {
    emitToolCall(parts, { callId: idOf(row.callId), name: row.name })
    parts.emit(toolDeniedOf(row))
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
      known.set(idOf(event.callId), { name: event.name, input: event.input, restored: true })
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

export const runAtlasTurn = async <T = unknown>(args: {
  agent: Agent<T>
  call: VercelCallInput
  signal?: AbortSignal | undefined
  emit: TurnSink
  redact?: Redact | undefined
}): Promise<TurnSettled<T>> => {
  const redact = args.redact ?? noRedaction
  const emit = redactingEmit({ emit: args.emit, redact })
  let reason: EFinishReason = EFinishReason.Stop
  let chunkUsage: ModelUsage | undefined
  let failure: Error | undefined
  let failed = false
  let streamedText = false
  const fail = (error: Error): void => {
    failure = error
    if (failed) return
    failed = true
    const text = redact(error.message, { kind: 'text' })
    args.emit({ type: 'error', error: new Error(typeof text === 'string' ? text : error.message) })
  }
  args.emit({ type: 'stream-start', warnings: [] })
  const history = await historyOf(args.agent)
  args.signal?.throwIfAborted()
  const readings = new TurnReadings()
  const parts: TurnParts = {
    emit,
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
        chunkUsage = event.chunk.usage
        return
      }
      if (event.chunk.type === 'error') {
        fail(new Error(event.chunk.message))
        return
      }
      if (event.chunk.type === 'text-delta') streamedText = true
      const call = callOfChunk(event.chunk)
      if (call !== undefined && call.type === 'tool-call') {
        emit(call)
        return
      }
      if (event.chunk.type === 'tool-input-start') {
        parts.known.set(idOf(event.chunk.callId), {
          name: event.chunk.name,
          input: parts.known.get(idOf(event.chunk.callId))?.input,
        })
        emit({
          type: 'tool-input-start',
          id: idOf(event.chunk.callId),
          toolName: event.chunk.name,
          providerExecuted: true,
          dynamic: true,
        })
        return
      }
      const part = partOfChunk(event.chunk)
      if (part !== undefined) emit(part)
    }),
    args.agent.on('event', (event) => {
      readings.record(event.event)
      emitEvent(parts, event)
    }),
  ]

  const call = args.call
  let outcome: AtlasTurnOutcome<T>
  try {
    outcome =
      call.kind === 'approval'
        ? await args.agent.respondToApproval(answerOf(call.answers, awaitingOf(history)))
        : await args.agent.send(call.text)
  } finally {
    args.signal?.removeEventListener('abort', onAbort)
    for (const stop of unsubscribe) stop()
  }
  const committed = readings.committedOf(outcome.runId)
  const turnUsage = vercelUsageOf(committed.usage ?? chunkUsage)
  if (failure === undefined && outcome.status === ETurnStatus.Failed)
    fail(outcome.cause instanceof Error ? outcome.cause : new Error(outcome.message))
  if (failure !== undefined)
    return {
      ok: false,
      error: failure,
      finishReason: { unified: 'error', raw: reason },
      usage: turnUsage,
    }
  if (outcome.status === ETurnStatus.Paused) {
    const callId = String(outcome.callId)
    if (!parts.asked.has(callId)) emitApproval(parts, callId)
    return { ok: true, outcome, finishReason: { unified: 'stop', raw: 'stop' }, usage: turnUsage }
  }
  const finish = committed.finish ?? reason
  if (outcome.status === ETurnStatus.Interrupted || outcome.status === ETurnStatus.HandoffPaused)
    return {
      ok: true,
      outcome,
      finishReason: { unified: 'interrupted', raw: finish },
      usage: turnUsage,
    }
  if (!streamedText && typeof outcome.text === 'string' && outcome.text.length > 0) {
    const id = 'atlas-text'
    const text = redact(outcome.text, { kind: 'text' })
    args.emit({ type: 'text-start', id })
    args.emit({
      type: 'text-delta',
      id,
      delta: typeof text === 'string' ? text : outcome.text,
    })
    args.emit({ type: 'text-end', id })
  }
  return {
    ok: true,
    outcome,
    finishReason: { unified: unifiedOf(finish), raw: finish },
    usage: turnUsage,
  }
}
