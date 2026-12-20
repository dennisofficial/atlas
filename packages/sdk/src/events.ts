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

type Waiter = (event: AgentEvent | undefined) => void

class EventStream {
  private readonly queue: AgentEvent[] = []
  private readonly waiters: Waiter[] = []
  private closed = false

  push(event: AgentEvent): void {
    if (this.closed) return
    const resume = this.waiters.shift()
    if (resume !== undefined) {
      resume(event)
      return
    }
    this.queue.push(event)
  }

  close(): void {
    this.closed = true
    this.queue.length = 0
    for (const resume of this.waiters.splice(0)) resume(undefined)
  }

  next(): Promise<AgentEvent | undefined> {
    if (this.closed) return Promise.resolve(undefined)
    const buffered = this.queue.shift()
    if (buffered !== undefined) return Promise.resolve(buffered)
    return new Promise<AgentEvent | undefined>((resolve) => {
      this.waiters.push(resolve)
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
    for (const handler of this.listeners) {
      try {
        handler(event)
      } catch {}
    }
  }

  events(): AsyncIterable<AgentEvent> {
    const stream = new EventStream()
    this.streams.add(stream)
    const close = (): void => {
      this.streams.delete(stream)
      stream.close()
    }
    return {
      [Symbol.asyncIterator]: () => ({
        next: async () => {
          const event = await stream.next()
          return event === undefined
            ? { done: true, value: undefined }
            : { done: false, value: event }
        },
        return: async () => {
          close()
          return { done: true, value: undefined }
        },
      }),
    }
  }
}
