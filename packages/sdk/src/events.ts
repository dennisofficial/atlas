import type { Event } from '@dltech/atlas-core'

import type { AgentOutputEvent, TurnOutcome } from '@dltech/atlas-agent'

import type { Redact } from './redact'
import { agentEventEgressOf } from './redact-event'

export type AgentEvent =
  | AgentOutputEvent
  | { type: 'event'; event: Event }
  | { type: 'turn-end'; outcome: TurnOutcome }

export type AgentEventOf<K extends AgentEvent['type']> = Extract<AgentEvent, { type: K }>

type Handler = (event: AgentEvent) => void

class EventStream {
  private readonly queue: AgentEvent[] = []
  private waiter: ((event: AgentEvent) => void) | undefined

  push(event: AgentEvent): void {
    if (this.waiter !== undefined) {
      const resume = this.waiter
      this.waiter = undefined
      resume(event)
      return
    }
    this.queue.push(event)
  }

  next(): Promise<AgentEvent> {
    const buffered = this.queue.shift()
    if (buffered !== undefined) return Promise.resolve(buffered)
    return new Promise<AgentEvent>((resolve) => {
      this.waiter = resolve
    })
  }
}

export class EventHub {
  private readonly listeners = new Set<Handler>()
  private readonly streams = new Set<EventStream>()
  private readonly egress: ReturnType<typeof agentEventEgressOf>

  constructor(
    private readonly observe?: (event: AgentEvent) => void,
    redact?: Redact | undefined,
  ) {
    this.egress = agentEventEgressOf(redact)
  }

  on<K extends AgentEvent['type']>(
    kind: K,
    listener: (event: AgentEventOf<K>) => void,
  ): () => void {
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
    this.observe?.(event)
    for (const outward of this.egress(event)) this.deliver(outward)
  }

  private deliver(event: AgentEvent): void {
    for (const stream of this.streams) stream.push(event)
    for (const handler of this.listeners) handler(event)
  }

  async *events(): AsyncIterable<AgentEvent> {
    const stream = new EventStream()
    this.streams.add(stream)
    try {
      for (;;) yield await stream.next()
    } finally {
      this.streams.delete(stream)
    }
  }
}
