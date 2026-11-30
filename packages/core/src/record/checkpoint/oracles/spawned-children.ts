import { agentLifecycleKind } from '../../../agents/roster'
import { EAgentStatus } from '../../../agents/status'
import type { Event, EventOfType } from '../../../events/envelope'
import type { ThreadId } from '../../../events/ids'
import { recordsLifecycle } from '../../../events/notice-stage'
import { lifecycleOf } from '../../../lifecycle/lifecycle'

export type ChildSettlement = { status: EAgentStatus; endedAt: string }

export type SpawnedChild = {
  agentId: ThreadId
  agentType: string
  intent: string
  group: string | undefined
  spawnedAt: string
  worktree: EventOfType<'agent-spawned'>['worktree']
  callId?: string | undefined
  settled?: ChildSettlement | undefined
}

export const openChildOf = (spawn: EventOfType<'agent-spawned'>): SpawnedChild => ({
  agentId: spawn.agentId,
  agentType: spawn.agentType,
  intent: spawn.intent,
  group: spawn.group,
  spawnedAt: spawn.at,
  worktree: spawn.worktree,
  ...(spawn.callId === undefined ? {} : { callId: spawn.callId }),
})

export const answeredCallIdsOf = (
  events: readonly { type: string; callId?: string | undefined }[],
): ReadonlySet<string> => {
  const answered = new Set<string>()
  for (const event of events) {
    if (event.type !== 'tool-result') continue
    if (event.callId !== undefined) answered.add(event.callId)
  }
  return answered
}

export const settledStatusOf = (status: EAgentStatus): EAgentStatus =>
  status === EAgentStatus.Running ? EAgentStatus.Stopped : status

export const settlementOf = (ending: EventOfType<'agent-ended'>): ChildSettlement => ({
  status: settledStatusOf(ending.status),
  endedAt: ending.at,
})

const lastLifecycleSeqOf = (events: readonly Event[]): ReadonlyMap<ThreadId, number> => {
  const seqs = new Map<ThreadId, number>()
  for (const event of events) {
    if (event.type !== 'agent-spawned' && event.type !== 'agent-restarted') continue
    seqs.set(event.agentId as ThreadId, event.seq)
  }
  return seqs
}

const lastEndingOf = (
  events: readonly Event[],
): ReadonlyMap<ThreadId, EventOfType<'agent-ended'>> => {
  const endings = new Map<ThreadId, EventOfType<'agent-ended'>>()
  for (const event of events) {
    if (event.type !== 'agent-ended' || !recordsLifecycle(event)) continue
    endings.set(event.agentId as ThreadId, event)
  }
  return endings
}

const settledSince = (args: {
  ending: EventOfType<'agent-ended'> | undefined
  lifecycleSeq: number | undefined
}): ChildSettlement | undefined => {
  const ending = args.ending
  if (ending === undefined) return undefined
  if (args.lifecycleSeq !== undefined && args.lifecycleSeq > ending.seq) return undefined
  return settlementOf(ending)
}

export const spawnedChildrenOf = (events: readonly Event[]): readonly SpawnedChild[] => {
  const byAgent = new Map<ThreadId, SpawnedChild>()
  const lifecycleSeqs = lastLifecycleSeqOf(events)
  const endings = lastEndingOf(events)
  for (const lifecycle of lifecycleOf(events, agentLifecycleKind)) {
    const agentId = lifecycle.key as ThreadId
    const settled = settledSince({
      ending: endings.get(agentId),
      lifecycleSeq: lifecycleSeqs.get(agentId),
    })
    byAgent.set(agentId, {
      ...openChildOf(lifecycle.started),
      ...(settled === undefined ? {} : { settled }),
    })
  }
  return [...byAgent.values()]
}
