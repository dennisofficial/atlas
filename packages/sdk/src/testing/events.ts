import type { AgentEvent } from '../events'
import type { Agent } from '../types'

export type AgentEventCollector = {
  /** Every event read so far, in arrival order. */
  readonly events: readonly AgentEvent[]
  /** Stop reading. The agent keeps running. */
  stop(): void
}

/** Read an agent's live events into a list, so a test can assert on what it emitted. */
export const collectAgentEvents = (agent: Agent<unknown>): AgentEventCollector => {
  const events: AgentEvent[] = []
  const iterator = agent.events()[Symbol.asyncIterator]()
  let stopped = false

  const close = (): void => {
    stopped = true
    Promise.resolve(iterator.return?.(undefined)).catch(() => undefined)
  }

  void (async () => {
    try {
      for (;;) {
        const next = await iterator.next()
        if (stopped || next.done === true) return
        events.push(next.value)
      }
    } catch {
      return
    }
  })()

  return {
    events,
    stop: close,
  }
}
