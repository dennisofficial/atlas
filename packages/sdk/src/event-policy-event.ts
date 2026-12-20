import { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
import type { Chunk, ModelUsage, WaitingForModel } from '@dltech/atlas-core'

import type { AgentEvent } from './events'
import { EVENT_ENVELOPE_FIELDS } from './event-policy-fields'
import { usageOf, waitingOf } from './event-policy-nested-shapes'
import { failureOf, policyBodyOf, stampOf } from './event-policy-row'
import { WITHHELD_ERROR_TEXT, type EventPolicy, type EventPolicyMark } from './event-policy-types'

type Marked = { chunk: Chunk; mark?: EventPolicyMark | undefined }

const markedOf = (event: object, mark: EventPolicyMark): AgentEvent =>
  ({ ...event, policy: mark }) as unknown as AgentEvent

const messageOf = (args: { message: string; policy: EventPolicy }): string =>
  args.policy.includeErrorText === false ? WITHHELD_ERROR_TEXT : args.message

const callChunkOf = (args: {
  chunk: Extract<Chunk, { type: 'tool-call' }>
  policy: EventPolicy
}): Marked => {
  const chunk = args.chunk
  const include = args.policy.includeToolInputs
  const base = { type: 'tool-call' as const, callId: chunk.callId, name: chunk.name }
  if (include === true) return { chunk: { ...base, input: chunk.input } }
  if (include === undefined || include === false)
    return { chunk: { ...base, input: undefined }, mark: { input: 'withheld' } }
  const value = include({ callId: String(chunk.callId), toolName: chunk.name, input: chunk.input })
  if (value === undefined)
    return { chunk: { ...base, input: undefined }, mark: { input: 'withheld' } }
  return { chunk: { ...base, input: value }, mark: { input: 'summary' } }
}

const chunkOf = (args: { chunk: Chunk; policy: EventPolicy }): Marked | undefined => {
  const { chunk, policy } = args
  switch (chunk.type) {
    case 'text-start':
    case 'text-end':
      return { chunk: { type: chunk.type, id: chunk.id } }
    case 'text-delta':
      return args.policy.includeAssistantText === false
        ? { chunk: { type: 'text-delta', id: chunk.id, text: '' }, mark: { text: 'withheld' } }
        : { chunk: { type: 'text-delta', id: chunk.id, text: chunk.text } }
    case 'reasoning-start':
    case 'reasoning-end':
      return policy.includeReasoning === true
        ? { chunk: { type: chunk.type, id: chunk.id } }
        : undefined
    case 'reasoning-delta':
      return policy.includeReasoning === true
        ? { chunk: { type: 'reasoning-delta', id: chunk.id, text: chunk.text } }
        : undefined
    case 'tool-input-start':
      return policy.includeToolInputs === true
        ? { chunk: { type: 'tool-input-start', callId: chunk.callId, name: chunk.name } }
        : undefined
    case 'tool-input-delta':
      return policy.includeToolInputs === true
        ? { chunk: { type: 'tool-input-delta', callId: chunk.callId, text: chunk.text } }
        : undefined
    case 'tool-input-end':
      return policy.includeToolInputs === true
        ? { chunk: { type: 'tool-input-end', callId: chunk.callId } }
        : undefined
    case 'tool-call':
      return callChunkOf({ chunk, policy })
    case 'finish':
      return {
        chunk: {
          type: 'finish',
          reason: chunk.reason,
          ...(chunk.usage === undefined ? {} : { usage: usageOf(chunk.usage) as ModelUsage }),
        },
      }
    case 'error':
      return { chunk: { type: 'error', message: messageOf({ message: chunk.message, policy }) } }
    default:
      return { chunk: { type: (chunk as { type: Chunk['type'] }).type } as Chunk }
  }
}

const outcomeOf = (args: { outcome: TurnOutcome; policy: EventPolicy }): TurnOutcome => {
  const { outcome, policy } = args
  const keepText = policy.includeErrorText !== false
  if (outcome.status === ETurnStatus.Failed) {
    const failure =
      outcome.failure === undefined
        ? {}
        : { failure: failureOf({ failure: outcome.failure, keepText }) }
    if (keepText) return { ...outcome, ...failure }
    return {
      status: ETurnStatus.Failed,
      runId: outcome.runId,
      message: WITHHELD_ERROR_TEXT,
      cause: undefined,
      ...failure,
    }
  }
  if (outcome.status === ETurnStatus.Paused)
    return {
      status: ETurnStatus.Paused,
      runId: outcome.runId,
      callId: outcome.callId,
      reason: policy.includeAssistantText === false ? '' : outcome.reason,
    }
  if (outcome.status === ETurnStatus.Interrupted)
    return { status: ETurnStatus.Interrupted, runId: outcome.runId, committed: outcome.committed }
  if (outcome.status === ETurnStatus.WaitingForModel)
    return {
      status: ETurnStatus.WaitingForModel,
      runId: outcome.runId,
      waiting: waitingOf(outcome.waiting) as WaitingForModel,
    }
  if (outcome.status === ETurnStatus.Parked)
    return { status: ETurnStatus.Parked, runId: outcome.runId, callId: outcome.callId }
  return { status: outcome.status, runId: outcome.runId }
}

const chunkEventOf = (args: {
  event: Extract<AgentEvent, { type: 'chunk' }>
  policy: EventPolicy
}): AgentEvent[] => {
  const chosen = chunkOf({ chunk: args.event.chunk, policy: args.policy })
  if (chosen === undefined) return []
  const rebuilt = { type: 'chunk' as const, key: args.event.key, chunk: chosen.chunk }
  return chosen.mark === undefined ? [rebuilt] : [markedOf(rebuilt, chosen.mark)]
}

/** One live event rebuilt from its allowlisted fields, or dropped when the policy withholds it. */
export const policyEventOf = (args: { event: AgentEvent; policy: EventPolicy }): AgentEvent[] => {
  const event = args.event
  switch (event.type) {
    case 'event': {
      const body = policyBodyOf({ body: event.event, policy: args.policy })
      if (body === undefined) return []
      const stamp = stampOf({
        item: event.event,
        keys: EVENT_ENVELOPE_FIELDS,
        policy: args.policy,
      })
      return [{ type: 'event', event: { ...stamp, ...body } } as unknown as AgentEvent]
    }
    case 'chunk':
      return chunkEventOf({ event, policy: args.policy })
    case 'tool-output':
      return args.policy.includeToolResults === true ? [event] : []
    case 'turn-end': {
      const paused = event.outcome.status === ETurnStatus.Paused
      const rebuilt = {
        type: 'turn-end' as const,
        outcome: outcomeOf({ outcome: event.outcome, policy: args.policy }),
      }
      return [
        paused && args.policy.includeAssistantText === false
          ? markedOf(rebuilt, { text: 'withheld' })
          : (rebuilt as AgentEvent),
      ]
    }
    case 'step-start':
      return [{ type: 'step-start', key: event.key }]
    case 'step-end':
      return [{ type: 'step-end', key: event.key, reason: event.reason }]
    case 'retrying':
      return [
        {
          type: 'retrying',
          attempt: event.attempt,
          maxAttempts: event.maxAttempts,
          reason: event.reason,
          delayMs: event.delayMs,
        },
      ]
    default:
      return [{ type: (event as { type: string }).type } as unknown as AgentEvent]
  }
}
