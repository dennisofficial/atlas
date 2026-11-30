import {
  EMPTY_VISIBILITY,
  answeredCallIdsOf,
  openChildOf,
  settledStatusOf,
  spawnedChildrenOf,
  type ChildSettlement,
  agentRoster,
  EAgentStatus,
  INBOX_KIND_EVENT,
  inboxEventOf,
  isSurviving,
  pendingInputsOf,
  stepVisibility,
  unendedSpawns,
  type Event,
  type EventOfType,
  type ThreadId,
  type RecordEvent,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { WorktreeEntryInfo } from '@dltech/atlas-plugin-sdk'

import { readInboxPages } from '../held-inbox'
import type { SessionRecord } from '../record/record-adapter'
import {
  CHILD_READ_CONCURRENCY,
  childWaitsOnInput,
  loopEventsOf,
  threadEventsOf,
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
  settled?: ChildSettlement | undefined
  keepIdle?: boolean | undefined
}

const waitsOnItsCallOf = (args: { child: OpenChild; answered: ReadonlySet<string> }): boolean =>
  args.child.settled === undefined &&
  args.child.callId !== undefined &&
  !args.answered.has(args.child.callId)

export const openChildrenOf = (events: readonly Event[]): readonly OpenChild[] => {
  const answered = answeredCallIdsOf(events)
  return unendedSpawns(events)
    .map(openChildOf)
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
  return { ...openChildOf(spawn), status: agent.status, endedAt: agent.endedAt }
}

const wasCompacted = (events: readonly RecordEvent[]): boolean =>
  events.some((event) => event.type === 'history-summarised')

const survivingEventsOf = async (args: {
  record: SessionRecord
  plane: ControlPlane
  threadId: ThreadId
}): Promise<RecordEvent[]> => {
  const cached = args.record.eventCache().eventsAfter(0)
  const events = wasCompacted(cached)
    ? await threadEventsOf({ plane: args.plane, threadId: args.threadId, visible: false })
    : cached
  const visibility = events.reduce(stepVisibility, EMPTY_VISIBILITY)
  return events.filter((event) => isSurviving(visibility, event))
}

const pendingSettlementsOf = async (args: {
  plane: ControlPlane
  sessionId: string
  events: readonly RecordEvent[]
}): Promise<ReadonlyMap<ThreadId, ChildSettlement>> => {
  const settlements = new Map<ThreadId, ChildSettlement>()
  for (const pending of pendingInputsOf(args.events).pending) {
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

const needsSpawnInit = async (args: { plane: ControlPlane; child: OpenChild }): Promise<boolean> =>
  threadEventsOf({ plane: args.plane, threadId: args.child.agentId, visible: false })
    .then((events) => events.length === 0)
    .catch(() => true)

const startedChildrenOf = async (args: {
  plane: ControlPlane
  children: readonly OpenChild[]
  answered: ReadonlySet<string>
}): Promise<readonly OpenChild[]> => {
  const kept = await pooledMap({
    items: args.children,
    limit: CHILD_READ_CONCURRENCY,
    work: async (child) =>
      waitsOnItsCallOf({ child, answered: args.answered }) &&
      (await needsSpawnInit({ plane: args.plane, child }))
        ? undefined
        : child,
  })
  return kept.filter((child): child is OpenChild => child !== undefined)
}

export const openChildren = async (args: {
  record: SessionRecord
  plane: ControlPlane
  sessionId: string
  threadId: ThreadId
}): Promise<readonly OpenChild[]> => {
  const events = await survivingEventsOf(args)
  const children = await startedChildrenOf({
    plane: args.plane,
    children: spawnedChildrenOf(loopEventsOf(events)),
    answered: answeredCallIdsOf(events),
  })
  const open = children.filter((child) => child.settled === undefined)
  const pending =
    open.length === 0
      ? new Map<ThreadId, ChildSettlement>()
      : await pendingSettlementsOf({
          plane: args.plane,
          sessionId: args.sessionId,
          events,
        })
  const checked = await pooledMap({
    items: children,
    limit: CHILD_READ_CONCURRENCY,
    work: (child) =>
      driveableOf({
        plane: args.plane,
        sessionId: args.sessionId,
        child,
        awaited: pending.get(child.agentId),
      }),
  })
  return checked.filter((child): child is OpenChild => child !== undefined)
}

const driveableOf = async (args: {
  plane: ControlPlane
  sessionId: string
  child: OpenChild
  awaited: ChildSettlement | undefined
}): Promise<OpenChild | undefined> => {
  const { child, awaited } = args
  if (child.settled === undefined && awaited === undefined) return child
  const waitsOnInput = await childWaitsOnInput(args)
  if (child.settled !== undefined) return waitsOnInput ? child : undefined
  return { ...child, settled: awaited, keepIdle: !waitsOnInput }
}
