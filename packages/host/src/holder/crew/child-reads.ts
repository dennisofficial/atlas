import {
  PENDING_INPUT_TYPES,
  loopStateOf,
  owesEndingOf,
  toLoopEvent,
  type Event,
  type RecordEvent,
  type RecordEventType,
  type ThreadId,
} from '@dltech/atlas-core'
import type { ControlPlane, ThreadSummaryRow } from '@dltech/atlas-control'

import { logPendingInputIdsOf, readThreadInbox } from '../held-inbox'
import type { InputCount } from './child-inputs'
import type { OpenChild } from './open-children'
import { pooledMap } from './pooled-map'

const READ_LIMIT = 1000
export const CHILD_READ_CONCURRENCY = 8

export const loopEventsOf = (events: readonly RecordEvent[]): Event[] =>
  events.flatMap((event) => {
    const loop = toLoopEvent({ event })
    return loop === undefined ? [] : [loop]
  })

export const threadEventsOf = async (args: {
  plane: ControlPlane
  threadId: ThreadId
  visible: boolean
  onlyTypes?: readonly RecordEventType[] | undefined
}): Promise<RecordEvent[]> => {
  const events: RecordEvent[] = []
  let afterSeq = 0
  for (;;) {
    const page = await args.plane.readEvents({
      threadId: args.threadId,
      afterSeq,
      limit: READ_LIMIT,
      visible: args.visible,
      ...(args.onlyTypes === undefined ? {} : { onlyTypes: args.onlyTypes }),
    })
    events.push(...page.events)
    if (page.next === undefined) return events
    afterSeq = page.next
  }
}

export type ChildFacts = {
  summaries: ReadonlyMap<string, ThreadSummaryRow>
  queued: ReadonlySet<string> | undefined
}

export const childFactsOf = async (args: {
  plane: ControlPlane
  sessionId: string
  foldVersion: string
  children: readonly { agentId: ThreadId }[]
}): Promise<ChildFacts> => {
  const threadIds = args.children.map((child) => child.agentId)
  const [summaries, queued] = await Promise.all([
    args.plane
      .readThreadSummaries({ threadIds, foldVersion: args.foldVersion })
      .catch(() => [] as ThreadSummaryRow[]),
    args.plane
      .queuedThreadIds({ sessionId: args.sessionId })
      .then((ids) => new Set(ids) as ReadonlySet<string>)
      .catch(() => undefined),
  ])
  return { summaries: new Map(summaries.map((row) => [row.threadId, row])), queued }
}

const atHeadOf = <T extends { atSeq: number; headHash: string }>(args: {
  summary: ThreadSummaryRow | undefined
  row: T | undefined
}): T | undefined => {
  const { summary, row } = args
  if (summary === undefined || row === undefined) return undefined
  return row.atSeq === summary.headSeq && row.headHash === summary.headHash ? row : undefined
}

const freshCheckpointOf = (summary: ThreadSummaryRow | undefined) =>
  atHeadOf({ summary, row: summary?.checkpoint })

const knownInputsOf = (summary: ThreadSummaryRow | undefined): number | undefined =>
  (freshCheckpointOf(summary) ?? atHeadOf({ summary, row: summary?.inputs }))?.pendingInputs

export const threadHasEvents = async (args: {
  plane: ControlPlane
  threadId: ThreadId
  visible: boolean
}): Promise<boolean> => {
  const page = await args.plane.readEvents({
    threadId: args.threadId,
    afterSeq: 0,
    limit: 1,
    visible: args.visible,
  })
  return page.events.length > 0
}

const childOwesEnding = async (args: { plane: ControlPlane; child: OpenChild }): Promise<boolean> =>
  threadEventsOf({ plane: args.plane, threadId: args.child.agentId, visible: true })
    .then((events) => owesEndingOf(loopStateOf({ events: loopEventsOf(events) })))
    .catch(() => true)

const childHasQueued = async (args: {
  plane: ControlPlane
  sessionId: string
  child: OpenChild
  facts: ChildFacts
}): Promise<boolean> => {
  if (args.facts.queued !== undefined) return args.facts.queued.has(args.child.agentId)
  return readThreadInbox({
    plane: args.plane,
    sessionId: args.sessionId,
    threadId: args.child.agentId,
  })
    .then((entries) => entries.length > 0)
    .catch(() => true)
}

export const childWaitsOnInput = async (args: {
  plane: ControlPlane
  sessionId: string
  child: OpenChild
  facts: ChildFacts
  onCounted?: ((count: InputCount) => void) | undefined
}): Promise<boolean> => {
  const summary = args.facts.summaries.get(args.child.agentId)
  if (summary?.headSeq === 0) return false
  const known = knownInputsOf(summary)
  if (known !== undefined) return known > 0 || (await childHasQueued(args))
  try {
    const inputs = await threadEventsOf({
      plane: args.plane,
      threadId: args.child.agentId,
      visible: false,
      onlyTypes: PENDING_INPUT_TYPES,
    })
    const pendingInputs = logPendingInputIdsOf(inputs).length
    if (summary !== undefined) {
      const { threadId, headSeq: atSeq, headHash } = summary
      args.onCounted?.({ threadId, atSeq, headHash, pendingInputs })
    }
    if (pendingInputs > 0) return true
    const started = await threadHasEvents({
      plane: args.plane,
      threadId: args.child.agentId,
      visible: true,
    })
    if (!started) return false
    return await childHasQueued(args)
  } catch {
    return false
  }
}

export const childrenAtWorkOf = async (args: {
  plane: ControlPlane
  sessionId: string
  foldVersion: string
  children: readonly OpenChild[]
}): Promise<number> => {
  const facts = await childFactsOf(args)
  const working = await pooledMap({
    items: args.children,
    limit: CHILD_READ_CONCURRENCY,
    work: (child) => childAtWork({ ...args, child, facts }),
  })
  return working.filter(Boolean).length
}

const childAtWork = async (args: {
  plane: ControlPlane
  sessionId: string
  child: OpenChild
  facts: ChildFacts
}): Promise<boolean> => {
  if (args.child.settled !== undefined) return childWaitsOnInput(args)
  if (await childHasQueued(args)) return true
  const checkpoint = freshCheckpointOf(args.facts.summaries.get(args.child.agentId))
  if (checkpoint !== undefined) return checkpoint.owesEnding
  return childOwesEnding(args)
}
