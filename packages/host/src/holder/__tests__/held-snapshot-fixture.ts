import {
  chainEvents,
  toRunId,
  toThreadId,
  type InboxEntry,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'

import { readHeldAction } from '../held-snapshot'
import type { SessionRuntime } from '../ports'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRecord } from '../record/record-adapter'
import { fakeEventCache } from './fake-event-cache'

const THREAD = toThreadId('thr_1')
const RUN = toRunId('run_1')
const PREPARED = { prepared: true, failure: undefined }
const UNPREPARED = { prepared: false, failure: undefined }

export const PARK_AT = '2026-11-25T10:00:00.000Z'

export const eventsOf = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({
    threadId: THREAD,
    runId: RUN,
    epoch: 1,
    at: '2026-11-12T03:00:00.000Z',
    bodies,
  })

const depsOf = (args: {
  entries?: readonly InboxEntry[] | undefined
  parkedAt?: string | null | undefined
  commandKind?: string | undefined
  now?: (() => number) | undefined
}): HeldSessionDeps =>
  ({
    sessionId: 'session-1',
    plane: {
      readInbox: async () => [...(args.entries ?? [])],
      readSession: async () => ({ podParkedAt: args.parkedAt ?? null }),
      endTerminals: async () => 0,
    } as unknown as ControlPlane,
    timers: { now: args.now ?? (() => 0), setTimeout: () => 0, clearTimeout: () => {} },
    ...(args.commandKind === undefined
      ? {}
      : { commands: { byInboxKind: new Map([[args.commandKind, {}]]) } }),
  }) as unknown as HeldSessionDeps

const recordOf = (events: readonly RecordEvent[], prepared: boolean): SessionRecord =>
  ({
    eventCache: () => ({
      ...fakeEventCache({ events: () => events }),
      bookkeeping: () => ({ workspace: () => (prepared ? PREPARED : UNPREPARED) }),
    }),
  }) as unknown as SessionRecord

export const snapshotOf = async (args: {
  events: readonly RecordEvent[]
  resumeAfterSeq?: number
  inbox?: readonly InboxEntry[] | undefined
  parked?: boolean | undefined
  turnRunning?: boolean | undefined
  commandKind?: string | undefined
  runningAgents?: readonly string[] | undefined
  rotationPending?: boolean | undefined
  holdUntil?: string | undefined
  prepared?: boolean | undefined
  now?: (() => number) | undefined
  runtime?: SessionRuntime | undefined
}) => {
  return await readHeldAction({
    deps: depsOf({
      entries: args.inbox,
      parkedAt: args.parked === true ? PARK_AT : null,
      ...(args.commandKind === undefined ? {} : { commandKind: args.commandKind }),
      now: args.now,
    }),
    threadId: THREAD,
    draining: false,
    turnRunning: args.turnRunning === true,
    resumeAfterSeq: args.resumeAfterSeq ?? 0,
    runtime: args.runtime,
    record: recordOf(args.events, args.prepared ?? true),
    preparing: false,
    setupRunning: false,
    childrenRunning: 0,
    runningAgents: args.runningAgents ?? [],
    rotationPending: args.rotationPending === true,
    summaryRunning: false,
    shellsOwedSince: undefined,
    holdUntil: args.holdUntil ?? null,
    archiveLatched: false,
    signal: new AbortController().signal,
  })
}

export const posted = (): RecordEventBody => ({
  type: 'input-posted',
  inboxId: 4,
  kind: 'message',
  postedAt: '2026-11-12T03:00:00.000Z',
  text: 'm4',
})
