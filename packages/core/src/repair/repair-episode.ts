import type { ThreadId } from '../events/ids'
import type { RunFailureAgent } from '../events/run-failure'
import type { RecordEvent } from '../record/event'
import { failureStopsOf } from './failure-stops'
import type { CredentialRepair, OpenStop } from './open-stop'
import { waitStopsOf } from './wait-stops'

export { stopOfEnding, stopOfFailure } from './failure-stops'
export {
  type CredentialRepair,
  ERepairSource,
  type OpenStop,
  REPAIRABLE_FAILURE_KINDS,
} from './open-stop'
export { ERepairAction, repairActionsOf } from './repair-actions'
export { waitStopsFrom } from './wait-stops'

const groupKeyOf = (stop: OpenStop): string => JSON.stringify([stop.providerId, stop.accountId])

const agentsOfGroup = (group: readonly OpenStop[]): readonly RunFailureAgent[] => {
  const agents = new Map<string, RunFailureAgent>()
  for (const stop of group) {
    if (stop.agent !== null && !agents.has(stop.agent.agentId)) {
      agents.set(stop.agent.agentId, stop.agent)
    }
  }
  return [...agents.values()]
}

export function credentialRepairOf(args: {
  mainThreadId: ThreadId
  events: readonly RecordEvent[]
}): CredentialRepair | null {
  return repairOfStops([...failureStopsOf(args), ...waitStopsOf(args)])
}

export function repairOfStops(unsorted: readonly OpenStop[]): CredentialRepair | null {
  const stops = [...unsorted].sort((a, b) => a.seq - b.seq)
  const newest = stops.at(-1)
  if (newest === undefined) return null
  const key = groupKeyOf(newest)
  const group = stops.filter((stop) => groupKeyOf(stop) === key)
  return {
    source: newest.source,
    providerId: newest.providerId,
    modelId: newest.modelId,
    accountId: newest.accountId,
    kind: newest.kind,
    reason: newest.reason,
    resetAt: newest.resetAt,
    since: newest.at,
    seq: newest.seq,
    main: group.some((stop) => stop.main),
    agents: agentsOfGroup(group),
  }
}
