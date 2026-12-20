import {
  toCallId,
  type Chunk,
  type Event,
  type RecordEvent,
  type RunFailure,
} from '@dltech/atlas-core'
import { ETurnStatus, type StepKey, type TurnOutcome } from '@dltech/atlas-agent'

import type { AgentEvent } from './events'
import { NESTED_IDENTITY_KEYS } from './identity-keys'
import { FAILURE_CONSTANTS } from './redact-constants'
import { noRedaction, redactValue, type Redact, type RedactKind } from './redact'
import { redactedBody } from './redact-drafts'
import { redactStreamOf } from './redact-stream'

type HeldKind = 'text' | 'reasoning' | 'tool-input' | 'tool-output'

type Held = {
  step: StepKey
  kind: HeldKind
  id: string
  name?: string | undefined
  stream?: 'stdout' | 'stderr' | undefined
}

const textOf = (redact: Redact, text: string, kind: RedactKind): string => {
  const redacted = redact(text, { kind })
  return typeof redacted === 'string' ? redacted : text
}

const chunkKeyOf = (step: StepKey, id: string): string =>
  `${step.runId}/${String(step.step)}/${String(step.attempt)}/${id}`

const redactedChunkOf = (chunk: Chunk, redact: Redact): Chunk => {
  if (chunk.type === 'tool-call')
    return {
      ...chunk,
      name: textOf(redact, chunk.name, 'text'),
      input: redactValue({
        redact,
        value: chunk.input,
        kind: 'tool-input',
        toolName: chunk.name,
      }),
    }
  if (chunk.type === 'error') return { ...chunk, message: textOf(redact, chunk.message, 'text') }
  return chunk
}

const messageOfCause = (cause: unknown): string => {
  if (cause instanceof Error) return cause.message
  return typeof cause === 'string' ? cause : ''
}

const redactedFailureOf = (failure: RunFailure, redact: Redact): RunFailure =>
  redactValue({
    redact,
    value: failure,
    kind: 'text',
    skipKeys: NESTED_IDENTITY_KEYS,
    constants: FAILURE_CONSTANTS,
  }) as RunFailure

const redactedOutcomeOf = (outcome: TurnOutcome, redact: Redact): TurnOutcome => {
  if (outcome.status === ETurnStatus.Paused)
    return { ...outcome, reason: textOf(redact, outcome.reason, 'text') }
  if (outcome.status !== ETurnStatus.Failed) return outcome
  const message = textOf(redact, outcome.message, 'text')
  return {
    ...outcome,
    message,
    cause:
      outcome.cause === undefined
        ? undefined
        : new Error(textOf(redact, messageOfCause(outcome.cause), 'text')),
    ...(outcome.failure === undefined
      ? {}
      : { failure: redactedFailureOf(outcome.failure, redact) }),
  }
}

const deltaEventOf = (args: { held: Held; text: string }): AgentEvent | undefined => {
  if (args.text === '') return undefined
  const held = args.held
  if (held.kind === 'tool-output')
    return {
      type: 'tool-output',
      output: { callId: toCallId(held.id), stream: held.stream ?? 'stdout', text: args.text },
    }
  if (held.kind === 'tool-input')
    return {
      type: 'chunk',
      key: held.step,
      chunk: { type: 'tool-input-delta', callId: toCallId(held.id), text: args.text },
    }
  return {
    type: 'chunk',
    key: held.step,
    chunk: {
      type: held.kind === 'reasoning' ? 'reasoning-delta' : 'text-delta',
      id: held.id,
      text: args.text,
    },
  }
}

/** One outward transform for a live agent event. It returns what a public listener may see. */
export type AgentEventEgress = {
  (event: AgentEvent): readonly AgentEvent[]
  /** Release the text still held back, when the stream ends without a block or turn end. */
  flush(): readonly AgentEvent[]
  /** Whether a live block still holds text or an open block, so a durable row must wait for it. */
  holding(): boolean
}

const recordRowOf = (event: AgentEvent): RecordEvent | undefined => {
  const value = event as { seq?: unknown; threadId?: unknown }
  if (typeof value.seq !== 'number' || typeof value.threadId !== 'string') return undefined
  return event as unknown as RecordEvent
}

const egressOf = (redact: Redact): AgentEventEgress => {
  const stream = redactStreamOf(redact)
  const held = new Map<string, Held>()

  const release = (key: string): AgentEvent[] => {
    const entry = held.get(key)
    if (entry === undefined) return []
    held.delete(key)
    const event = deltaEventOf({ held: entry, text: stream.flush(key) })
    return event === undefined ? [] : [event]
  }

  const releaseAll = (): AgentEvent[] => {
    const events: AgentEvent[] = []
    for (const key of [...held.keys()]) events.push(...release(key))
    return events
  }

  const push = (args: {
    key: string
    entry: Held
    text: string
    toolName?: string | undefined
  }): AgentEvent | undefined => {
    held.set(args.key, args.entry)
    const text = stream.push({
      key: args.key,
      kind: args.entry.kind,
      text: args.text,
      toolName: args.toolName,
    })
    const event = deltaEventOf({ held: args.entry, text })
    return event
  }

  const chunkEvents = (event: Extract<AgentEvent, { type: 'chunk' }>): AgentEvent[] => {
    const chunk = event.chunk
    const step = event.key
    if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') {
      const kind = chunk.type === 'text-delta' ? 'text' : 'reasoning'
      const key = chunkKeyOf(step, `${kind}:${chunk.id}`)
      const delta = push({
        key,
        entry: { step, kind, id: chunk.id },
        text: chunk.text,
      })
      return delta === undefined ? [] : [delta]
    }
    if (chunk.type === 'text-end' || chunk.type === 'reasoning-end') {
      const kind = chunk.type === 'text-end' ? 'text' : 'reasoning'
      const key = chunkKeyOf(step, `${kind}:${chunk.id}`)
      return [...release(key), event]
    }
    if (chunk.type === 'tool-input-start') {
      const key = chunkKeyOf(step, `input:${String(chunk.callId)}`)
      held.set(key, { step, kind: 'tool-input', id: String(chunk.callId), name: chunk.name })
      return [{ ...event, chunk: { ...chunk, name: textOf(redact, chunk.name, 'text') } }]
    }
    if (chunk.type === 'tool-input-delta') {
      const key = chunkKeyOf(step, `input:${String(chunk.callId)}`)
      const release1 = push({
        key,
        entry: {
          step,
          kind: 'tool-input',
          id: String(chunk.callId),
          name: held.get(key)?.name,
        },
        text: chunk.text,
      })
      return release1 === undefined ? [] : [release1]
    }
    if (chunk.type === 'tool-input-end') {
      const key = chunkKeyOf(step, `input:${String(chunk.callId)}`)
      return [...release(key), event]
    }
    return [{ ...event, chunk: redactedChunkOf(chunk, redact) }]
  }

  const transform = (event: AgentEvent): AgentEvent[] => {
    const row = recordRowOf(event)
    if (row !== undefined) return [redactedBody({ body: row, redact }) as unknown as AgentEvent]
    if (event.type === 'event')
      return [
        {
          ...event,
          event: redactedBody({ body: event.event as RecordEvent, redact }) as Event,
        },
      ]
    if (event.type === 'chunk') return chunkEvents(event)
    if (event.type === 'tool-output') {
      const key = `output:${String(event.output.callId)}/${event.output.stream}`
      const previous = held.get(key)
      const released = push({
        key,
        entry: {
          step: previous?.step ?? { runId: '', step: 0, attempt: 0 },
          kind: 'tool-output',
          id: String(event.output.callId),
          stream: event.output.stream,
        },
        text: event.output.text,
      })
      return released === undefined ? [] : [released]
    }
    if (event.type === 'turn-end') {
      const released = releaseAll()
      return [...released, { ...event, outcome: redactedOutcomeOf(event.outcome, redact) }]
    }
    if (event.type === 'step-end') return [...releaseAll(), event]
    return [event]
  }
  return Object.assign(transform, { flush: releaseAll, holding: () => held.size > 0 })
}

/**
 * Build the single egress for live events. A trailing partial token is held back; the held part is
 * released as its own event at a block or turn end.
 */
export const agentEventEgressOf = (redact: Redact | undefined): AgentEventEgress => {
  const policy = redact ?? noRedaction
  if (policy === noRedaction)
    return Object.assign((event: AgentEvent) => [event], { flush: () => [], holding: () => false })
  return egressOf(policy)
}
