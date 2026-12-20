import type { RecordEvent } from '@dltech/atlas-core'

import type { AgentEvent } from './events'
import { policyEventOf } from './event-policy-event'
import { policyRowOf } from './event-policy-row'
import { WITHHELD_ERROR_TEXT, type EventPolicy } from './event-policy-types'
import type { AgentEventEgress } from './redact-event'
import type { RemoteEvent } from './remote/types'

export {
  eventPolicyMarkOf,
  WITHHELD_ERROR_TEXT,
  type EventPolicy,
  type EventPolicyField,
  type EventPolicyMark,
} from './event-policy-types'

const AGENT_EVENT_TYPES: ReadonlySet<string> = new Set([
  'event',
  'chunk',
  'step-start',
  'step-end',
  'retrying',
  'tool-output',
  'turn-end',
])

type StampedRow = { seq: number; type: string }

const isStampedRow = (item: { type: string }): item is StampedRow =>
  'seq' in item && typeof (item as { seq?: unknown }).seq === 'number'

/** A `stream-error` keeps how many events were missed; its text follows `includeErrorText`. */
const streamErrorOf = (args: { event: RemoteEvent; policy: EventPolicy }): RemoteEvent => ({
  type: 'stream-error',
  ...(args.event.id === undefined ? {} : { id: args.event.id }),
  ...(args.event.message === undefined
    ? {}
    : {
        message:
          args.policy.includeErrorText === false ? WITHHELD_ERROR_TEXT : String(args.event.message),
      }),
  ...(args.event.dropped === undefined ? {} : { dropped: args.event.dropped }),
  ...(typeof args.event.seq === 'number' ? { seq: args.event.seq } : {}),
})

export type EventPolicyEgress = ((item: { type: string }) => readonly RemoteEvent[]) & {
  flush(): readonly RemoteEvent[]
}

/** The egress a sink applies: live events, stored rows and a stream error each keep their safe fields. */
export const eventPolicyEgressOf = (policy: EventPolicy): EventPolicyEgress => {
  const outwardOf = (item: { type: string }): readonly RemoteEvent[] => {
    if (item.type === 'stream-error') return [streamErrorOf({ event: item, policy })]
    if (AGENT_EVENT_TYPES.has(item.type))
      return policyEventOf({ event: item as AgentEvent, policy }) as readonly RemoteEvent[]
    if (!isStampedRow(item)) return [{ type: item.type }]
    const row = policyRowOf({ row: item as unknown as RecordEvent, policy })
    return row === undefined ? [] : [row as unknown as RemoteEvent]
  }
  return Object.assign(outwardOf, { flush: (): readonly RemoteEvent[] => [] })
}

/** One transform for a live agent event, applied before it leaves the process. It holds nothing back. */
export const applyEventPolicy = (policy: EventPolicy): AgentEventEgress =>
  Object.assign((event: AgentEvent) => policyEventOf({ event, policy }), {
    flush: () => [],
    holding: () => false,
  })

/** Apply the policy to a recorded array of live events, as one egress would. */
export const applyEventPolicyToEvents = (args: {
  events: readonly AgentEvent[]
  policy: EventPolicy
}): AgentEvent[] => {
  const egress = applyEventPolicy(args.policy)
  const converted = args.events.flatMap((event) => egress(event))
  return [...converted, ...egress.flush()]
}

/** Apply the policy to `agent.history()` rows, so a stored replay carries the same safe values. */
export const applyEventPolicyToRows = (args: {
  rows: readonly RecordEvent[]
  policy: EventPolicy
}): RecordEvent[] => {
  const rows: RecordEvent[] = []
  for (const row of args.rows) {
    const converted = policyRowOf({ row, policy: args.policy })
    if (converted !== undefined) rows.push(converted)
  }
  return rows
}
