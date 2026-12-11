import type { Chunk, ERetryReason, EStepEndReason, Event } from '@dltech/atlas-core'

import type { AgentOutputEvent, StepKey, TurnOutcome } from '@dltech/atlas-agent'

export enum EAgentEvent {
  StepStart = 'step-start',
  TextDelta = 'text-delta',
  ReasoningDelta = 'reasoning-delta',
  ToolInputDelta = 'tool-input-delta',
  StepEnd = 'step-end',
  ToolOutput = 'tool-output',
  Retrying = 'retrying',
  Event = 'event',
  TurnEnd = 'turn-end',
}

export type AgentEvent =
  | { type: EAgentEvent.StepStart; key: StepKey }
  | { type: EAgentEvent.TextDelta; key: StepKey; text: string }
  | { type: EAgentEvent.ReasoningDelta; key: StepKey; text: string }
  | { type: EAgentEvent.ToolInputDelta; key: StepKey; text: string }
  | { type: EAgentEvent.StepEnd; key: StepKey; reason: EStepEndReason }
  | { type: EAgentEvent.ToolOutput; callId: string; text: string }
  | {
      type: EAgentEvent.Retrying
      attempt: number
      maxAttempts: number
      reason: ERetryReason
      delayMs: number
    }
  | { type: EAgentEvent.Event; event: Event }
  | { type: EAgentEvent.TurnEnd; outcome: TurnOutcome }

export type AgentEventOf<K extends EAgentEvent> = Extract<AgentEvent, { type: K }>

const deltaOf = (key: StepKey, chunk: Chunk): AgentEvent | undefined => {
  if (chunk.type === 'text-delta') return { type: EAgentEvent.TextDelta, key, text: chunk.text }
  if (chunk.type === 'reasoning-delta')
    return { type: EAgentEvent.ReasoningDelta, key, text: chunk.text }
  if (chunk.type === 'tool-input-delta')
    return { type: EAgentEvent.ToolInputDelta, key, text: chunk.text }
  return undefined
}

export const agentEventOfOutput = (event: AgentOutputEvent): AgentEvent | undefined => {
  switch (event.type) {
    case 'step-start':
      return { type: EAgentEvent.StepStart, key: event.key }
    case 'step-end':
      return { type: EAgentEvent.StepEnd, key: event.key, reason: event.reason }
    case 'tool-output':
      return { type: EAgentEvent.ToolOutput, callId: event.output.callId, text: event.output.text }
    case 'retrying':
      return {
        type: EAgentEvent.Retrying,
        attempt: event.attempt,
        maxAttempts: event.maxAttempts,
        reason: event.reason,
        delayMs: event.delayMs,
      }
    case 'chunk':
      return deltaOf(event.key, event.chunk)
    default:
      return undefined
  }
}

type Handler = (event: AgentEvent) => void

export class EventHub {
  private readonly listeners = new Set<Handler>()
  private readonly buffer: AgentEvent[] = []
  private waiter: ((event: AgentEvent) => void) | undefined
  private iterators = 0

  on<K extends EAgentEvent>(kind: K, listener: (event: AgentEventOf<K>) => void): () => void {
    const handler: Handler = (event) => {
      if (event.type !== kind) return
      listener(event as AgentEventOf<K>)
    }
    this.listeners.add(handler)
    return () => {
      this.listeners.delete(handler)
    }
  }

  emit(event: AgentEvent): void {
    if (this.waiter !== undefined) {
      const resume = this.waiter
      this.waiter = undefined
      resume(event)
    } else if (this.iterators > 0) {
      this.buffer.push(event)
    }
    for (const handler of this.listeners) handler(event)
  }

  async *events(): AsyncIterable<AgentEvent> {
    this.iterators += 1
    try {
      for (;;) {
        const buffered = this.buffer.shift()
        if (buffered !== undefined) {
          yield buffered
          continue
        }
        yield await new Promise<AgentEvent>((resolve) => {
          this.waiter = resolve
        })
      }
    } finally {
      this.iterators -= 1
    }
  }
}
