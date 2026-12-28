import type { AgentEvent } from '../events'
import { eventPolicyEgressOf, type EventPolicy } from '../event-policy'
import { agentEventEgressOf, type AgentEventEgress } from '../redact-event'
import type { Redact } from '../redact'
import type { DurableLogRow, RemoteEvent } from './types'

export const isLogRow = (event: { type: string }): boolean =>
  event.type === 'event' || ('seq' in event && typeof (event as { seq?: unknown }).seq === 'number')

export const isEndEvent = (event: { type: string }): boolean =>
  event.type === 'turn-end' || event.type === 'step-end'

/** The event policy and the redactor, applied in that order to every event that leaves the VM. */
export type Outward = {
  egress: AgentEventEgress
  ofRow: (row: DurableLogRow) => RemoteEvent[]
  ofLive: (event: RemoteEvent) => readonly RemoteEvent[]
}

export const outwardOf = (args: {
  policy?: EventPolicy | undefined
  redact?: Redact | undefined
}): Outward => {
  const egress: AgentEventEgress = agentEventEgressOf(args.redact)
  const policy = args.policy === undefined ? undefined : eventPolicyEgressOf(args.policy)
  const eventOf = (event: RemoteEvent): readonly RemoteEvent[] =>
    (policy === undefined ? [event] : policy(event)).flatMap(
      (outward) => egress(outward as AgentEvent) as readonly RemoteEvent[],
    )
  return { egress, ofRow: (row) => [...eventOf(row)], ofLive: eventOf }
}
