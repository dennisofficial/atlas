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
  let stopped = false

  void (async () => {
    for await (const event of agent.events()) {
      if (stopped) return
      events.push(event)
    }
  })()

  return {
    events,
    stop: () => {
      stopped = true
    },
  }
}
