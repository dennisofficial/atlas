import type { ControlPlane } from '@dltech/atlas-control'
import {
  EAgentStatus,
  EHeldAction,
  INBOX_KIND_EVENT,
  INBOX_KIND_STOP,
  chainEvents,
  foldHostState,
  initialHostState,
  toRunId,
  toThreadId,
  type EventDraft,
  type InboxEntry,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import type { HeldSessionDeps } from '../held-session-deps'
import { readHeldAction } from '../held-snapshot'
import type { SessionRecord } from '../record/record-adapter'
import { eventsOf } from './operator-answer-rig'

export const NOW = Date.parse('2026-11-23T09:00:00.000Z')
export const THREAD = toThreadId('thread-parent')
export const RUN = toRunId('run-1')
const PREPARED = { prepared: true, failure: undefined }

export const A = toThreadId('thread-child-a')
export const B = toThreadId('thread-child-b')

export const endedDraft = (agentId: typeof A, held?: boolean): EventDraft => ({
  type: 'agent-ended',
  agentId,
  agentType: 'explore',
  intent: String(agentId),
  status: EAgentStatus.Finished,
  prose: 'done',
  turns: 1,
  toolCalls: 1,
  ...(held === undefined ? {} : { held }),
})

export const reportedDraft = (agentId: typeof A): EventDraft => ({
  type: 'agent-reported',
  agentId,
  agentType: 'explore',
  intent: String(agentId),
  prose: 'found the callers',
})

export const entryOf = (args: { inboxId: number; event: EventDraft }): InboxEntry => ({
  sessionId: 'session-1',
  inboxId: args.inboxId,
  kind: INBOX_KIND_EVENT,
  payload: JSON.stringify({ event: args.event }),
  postedAt: new Date(NOW).toISOString(),
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

export const archiveStopOf = (inboxId: number): InboxEntry => ({
  sessionId: 'session-1',
  inboxId,
  kind: INBOX_KIND_STOP,
  payload: JSON.stringify({ cause: 'archive' }),
  postedAt: new Date(NOW).toISOString(),
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

export const rowsOf = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({
    threadId: THREAD,
    runId: RUN,
    epoch: 1,
    at: new Date(NOW).toISOString(),
    bodies,
  })

export const postedNotice = (args: { inboxId: number; event: EventDraft }): RecordEventBody => ({
  type: 'input-posted',
  inboxId: args.inboxId,
  kind: INBOX_KIND_EVENT,
  postedAt: new Date(NOW).toISOString(),
  event: args.event,
})

const depsOf = (entries: readonly InboxEntry[]): HeldSessionDeps =>
  ({
    sessionId: 'session-1',
    plane: {
      readInbox: async () => entries,
      readSession: async () => ({ podParkedAt: null }),
      endTerminals: async () => 0,
    } as unknown as ControlPlane,
    timers: { now: () => 0 },
  }) as unknown as HeldSessionDeps

const recordOf = (args: { bodies: readonly RecordEventBody[] }): SessionRecord => {
  const rows = rowsOf(args.bodies)
  return {
    eventCache: () => ({
      bookkeeping: () => ({ workspace: () => PREPARED }),
      windowEvents: () => rows,
      hostState: () =>
        foldHostState({ state: { ...initialHostState, threadId: THREAD }, events: rows }),
      loopEventsAfter: (seq: number) => eventsOf([]).filter((event) => event.seq > seq),
    }),
  } as unknown as SessionRecord
}

export const readOf = async (args: {
  entries: readonly InboxEntry[]
  bodies: readonly RecordEventBody[]
  childrenRunning: number
  runningAgents?: readonly string[] | undefined
  rotationPending?: boolean | undefined
}) =>
  await readHeldAction({
    deps: depsOf(args.entries),
    threadId: THREAD,
    draining: false,
    turnRunning: false,
    resumeAfterSeq: 0,
    runtime: undefined,
    record: recordOf({ bodies: args.bodies }),
    preparing: false,
    setupRunning: false,
    childrenRunning: args.childrenRunning,
    runningAgents: args.runningAgents ?? [],
    rotationPending: args.rotationPending === true,
    summaryRunning: false,
    shellsOwedSince: undefined,
    holdUntil: null,
    archiveLatched: false,
    signal: new AbortController().signal,
  })

export const actionOf = async (args: {
  entries: readonly InboxEntry[]
  bodies: readonly RecordEventBody[]
  childrenRunning: number
  runningAgents?: readonly string[] | undefined
  rotationPending?: boolean | undefined
}): Promise<EHeldAction> => {
  const { action } = await readOf(args)
  return action
}
