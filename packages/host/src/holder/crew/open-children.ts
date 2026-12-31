import {
  agentModelSetOf,
  answeredCallIdsOf,
  openChildOf,
  settledStatusOf,
  spawnedChildrenOf,
  type ChildSettlement,
  agentRoster,
  type AgentModel,
  crewChildrenOf,
  EAgentStatus,
  INBOX_KIND_EVENT,
  inboxEventOf,
  unendedSpawns,
  type CrewChild,
  type Event,
  type EventOfType,
  type PendingInputsState,
  type ThreadId,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { WorktreeEntryInfo } from '@dltech/atlas-plugin-sdk'

import { readInboxPages } from '../held-inbox'
import type { SessionRecord } from '../record/record-adapter'
import {
  CHILD_READ_CONCURRENCY,
  childFactsOf,
  childWaitsOnInput,
  type ChildFacts,
} from './child-reads'
import { pooledMap } from './pooled-map'

export type { ChildSettlement } from '@dltech/atlas-core'

export type OpenChild = {
  agentId: ThreadId
  agentType: string
  intent: string
  group: string | undefined
  spawnedAt: string
  worktree: WorktreeEntryInfo | undefined
  callId?: string | undefined
  model?: AgentModel | undefined
  settled?: ChildSettlement | undefined
  keepIdle?: boolean | undefined
}

export const recordedChildOf = (child: OpenChild) => ({
  agentId: child.agentId,
  agentType: child.agentType,
  intent: child.intent,
  spawnedAt: child.spawnedAt,
  ...(child.group === undefined ? {} : { group: child.group }),
  ...(child.worktree === undefined ? {} : { worktree: child.worktree }),
  ...(child.model === undefined ? {} : { model: child.model }),
})

const spawnedOf = (args: {
  events: readonly Event[]
  spawn: EventOfType<'agent-spawned'>
}): OpenChild => ({
  ...openChildOf(args.spawn),
  model: agentModelSetOf({ events: args.events, agentId: args.spawn.agentId }),
})

const waitsOnItsCallOf = (args: { child: OpenChild; answered: ReadonlySet<string> }): boolean =>
  args.child.settled === undefined &&
  args.child.callId !== undefined &&
  !args.answered.has(args.child.callId)

export const openChildrenOf = (events: readonly Event[]): readonly OpenChild[] => {
  const answered = answeredCallIdsOf(events)
  return unendedSpawns(events)
    .map((spawn) => spawnedOf({ events, spawn }))
    .filter((child) => !waitsOnItsCallOf({ child, answered }))
}

export { spawnedChildrenOf }

export type SettledChild = OpenChild & { status: EAgentStatus; endedAt: string }

export const settledChildOf = (args: {
  events: readonly Event[]
  threadId: ThreadId
  agentId: ThreadId
}): SettledChild | undefined => {
  const spawn = args.events.findLast(
    (event): event is EventOfType<'agent-spawned'> =>
      event.type === 'agent-spawned' && event.agentId === args.agentId,
  )
  const agent = agentRoster({ events: args.events, threadId: args.threadId }).find(
    (candidate) => candidate.agentId === args.agentId && candidate.endedAt !== undefined,
  )
  if (spawn === undefined || agent?.endedAt === undefined) return undefined
  return {
    ...spawnedOf({ events: args.events, spawn }),
    status: agent.status,
    endedAt: agent.endedAt,
  }
}

const pendingSettlementsOf = async (args: {
  plane: ControlPlane
  sessionId: string
  pending: PendingInputsState
}): Promise<ReadonlyMap<ThreadId, ChildSettlement>> => {
  const settlements = new Map<ThreadId, ChildSettlement>()
  for (const pending of args.pending.pending) {
    if (pending.event?.type !== 'agent-ended') continue
    settlements.set(pending.event.agentId, {
      status: settledStatusOf(pending.event.status),
      endedAt: pending.at,
    })
  }
  const entries = await readInboxPages({
    plane: args.plane,
    sessionId: args.sessionId,
    forThread: null,
  })
  for (const entry of entries) {
    if (entry.kind !== INBOX_KIND_EVENT) continue
    const read = inboxEventOf(entry.payload)
    if (!read.ok || read.event.type !== 'agent-ended') continue
    settlements.set(read.event.agentId, {
      status: settledStatusOf(read.event.status),
      endedAt: entry.postedAt,
    })
  }
  return settlements
}

const needsSpawnInit = (args: { facts: ChildFacts; child: OpenChild }): boolean => {
  const summary = args.facts.summaries.get(args.child.agentId)
  return summary === undefined || summary.headSeq === 0
}

const waitsOnItsCall = (child: CrewChild): boolean =>
  child.settled === undefined && child.callId !== undefined && !child.answered

const startedChildrenOf = (args: {
  children: readonly CrewChild[]
  facts: ChildFacts
}): readonly OpenChild[] =>
  args.children
    .filter((child) => !(waitsOnItsCall(child) && needsSpawnInit({ facts: args.facts, child })))
    .map(({ answered: _answered, ...child }) => child)

export const openChildren = async (args: {
  record: SessionRecord
  plane: ControlPlane
  sessionId: string
  threadId: ThreadId
}): Promise<readonly OpenChild[]> => {
  const state = args.record.eventCache().hostState()
  const crew = crewChildrenOf(state)
  const facts = await childFactsOf({
    ...args,
    foldVersion: args.record.eventCache().foldVersion(),
    children: crew,
  })
  const children = startedChildrenOf({ children: crew, facts })
  const open = children.filter((child) => child.settled === undefined)
  const pending =
    open.length === 0
      ? new Map<ThreadId, ChildSettlement>()
      : await pendingSettlementsOf({
          plane: args.plane,
          sessionId: args.sessionId,
          pending: state.pending,
        })
  const checked = await pooledMap({
    items: children,
    limit: CHILD_READ_CONCURRENCY,
    work: (child) =>
      driveableOf({
        plane: args.plane,
        sessionId: args.sessionId,
        child,
        facts,
        awaited: pending.get(child.agentId),
      }),
  })
  return checked.filter((child): child is OpenChild => child !== undefined)
}

const driveableOf = async (args: {
  plane: ControlPlane
  sessionId: string
  child: OpenChild
  facts: ChildFacts
  awaited: ChildSettlement | undefined
}): Promise<OpenChild | undefined> => {
  const { child, awaited } = args
  if (child.settled === undefined && awaited === undefined) return child
  const waitsOnInput = await childWaitsOnInput(args)
  if (child.settled !== undefined) return waitsOnInput ? child : undefined
  return { ...child, settled: awaited, keepIdle: !waitsOnInput }
}
