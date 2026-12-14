import type { ThreadId } from '../events/ids'
import {
  ERunFailureKind,
  runFailureKindOfProviderKind,
  type RunFailureAgent,
} from '../events/run-failure'
import { EWaitEpisodeKind, type WaitingForModel } from '../model-recovery/waiting'
import { projectWaiting, waitEpisodeGroupKey } from '../model-recovery/waiting-projector'
import type { RecordEvent } from '../record/event'
import { ERepairSource, type OpenStop } from './open-stop'

type WaitingEvent = Extract<RecordEvent, { type: 'model-waiting' | 'model-wait-cleared' }>

const isWaitingEvent = (event: RecordEvent): event is WaitingEvent =>
  event.type === 'model-waiting' || event.type === 'model-wait-cleared'

const spawnedAgentsOf = (events: readonly RecordEvent[]): ReadonlyMap<string, RunFailureAgent> => {
  const spawned = new Map<string, RunFailureAgent>()
  for (const event of events) {
    if (event.type === 'agent-spawned') {
      spawned.set(event.agentId, {
        agentId: event.agentId,
        agentType: event.agentType,
        intent: event.intent,
      })
    }
  }
  return spawned
}

const agentOfThread = ({
  spawned,
  threadId,
}: {
  spawned: ReadonlyMap<string, RunFailureAgent>
  threadId: ThreadId
}): RunFailureAgent => spawned.get(threadId) ?? { agentId: threadId, agentType: '', intent: '' }

const latestWaitEventsOf = (
  events: readonly RecordEvent[],
): ReadonlyMap<string, Extract<RecordEvent, { type: 'model-waiting' }>> => {
  const latest = new Map<string, Extract<RecordEvent, { type: 'model-waiting' }>>()
  for (const event of events) {
    if (event.type === 'model-waiting') {
      latest.set(waitEpisodeGroupKey(event.waiting.episode), event)
    }
  }
  return latest
}

export function waitStopsOf({
  mainThreadId,
  events,
}: {
  mainThreadId: ThreadId
  events: readonly RecordEvent[]
}): readonly OpenStop[] {
  return waitStopsFrom({
    mainThreadId,
    spawned: spawnedAgentsOf(events),
    latest: latestWaitEventsOf(events),
    waiting: projectWaiting(events.filter(isWaitingEvent)),
  })
}

export function waitStopsFrom({
  mainThreadId,
  spawned,
  latest,
  waiting: waits,
}: {
  mainThreadId: ThreadId
  spawned: ReadonlyMap<string, RunFailureAgent>
  latest: ReadonlyMap<string, { seq: number; at: string }>
  waiting: readonly WaitingForModel[]
}): readonly OpenStop[] {
  return waits.flatMap((waiting) => {
    if (waiting.episode.kind !== EWaitEpisodeKind.Credential) return []
    const opening = latest.get(waitEpisodeGroupKey(waiting.episode))
    if (opening === undefined) return []
    return waiting.affectedThreadIds.map((threadId) => ({
      seq: opening.seq,
      at: opening.at,
      source: ERepairSource.Waiting,
      providerId: waiting.providerId,
      accountId: waiting.accountId,
      modelId: waiting.modelId,
      kind:
        waiting.reason === null
          ? ERunFailureKind.Other
          : runFailureKindOfProviderKind(waiting.reason),
      reason: waiting.reason,
      resetAt: waiting.resetAt,
      main: threadId === mainThreadId,
      agent: threadId === mainThreadId ? null : agentOfThread({ spawned, threadId }),
    }))
  })
}
