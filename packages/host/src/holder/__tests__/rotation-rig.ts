import { SequentialIds } from '@dltech/atlas-agent/testing'
import {
  toRunId,
  toThreadId,
  type EContextThreadKind,
  type EventDraft,
  type ModelPort,
  type RecordEvent,
  type RotationPendingAgent,
  type RotationSettings,
} from '@dltech/atlas-core'
import { ELogSeverity, LogPort, type LogEntry, type TracePort } from '@dltech/atlas-observability'

import type { HeldRotationRecord } from '../rotation'
import { HeldRotation } from '../rotation'
import { fakeEventCache } from './fake-event-cache'
import { THREAD } from './holder-rig'

export const THREAD_ID = toThreadId(THREAD)

export class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
  warnings(): string[] {
    return this.entries
      .filter((entry) => entry.severity === ELogSeverity.Warn)
      .map((entry) => entry.message)
  }
}

const EVENT_AT = '2026-11-23T12:00:00.000Z'

const userSaidEvent = (): RecordEvent =>
  ({
    type: 'user-said',
    seq: 0,
    id: 'event-0',
    threadId: THREAD_ID,
    runId: toRunId('run-0'),
    epoch: 1,
    at: EVENT_AT,
    text: 'do the work',
  }) as unknown as RecordEvent

const usageEvent = (args: { used: number; window: number }): RecordEvent =>
  ({
    type: 'assistant-said',
    seq: 1,
    id: 'event-1',
    threadId: THREAD_ID,
    runId: toRunId('run-1'),
    epoch: 1,
    at: EVENT_AT,
    parts: [{ type: 'text', text: 'work so far' }],
    usage: { inputTokens: args.used, outputTokens: 0, contextWindow: args.window },
  }) as unknown as RecordEvent

const pendingEvent = (over: {
  instructions?: string | undefined
  auto?: { percent: number } | undefined
}): RecordEvent =>
  ({
    type: 'rotation-pending',
    seq: 2,
    id: 'event-2',
    threadId: THREAD_ID,
    runId: toRunId('run-2'),
    epoch: 1,
    at: EVENT_AT,
    agents: [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }],
    ...over,
  }) as unknown as RecordEvent

export const rotationOver = (args: {
  used: number
  atPercent: number
  model: ModelPort
  runningAgents?: (() => readonly RotationPendingAgent[]) | undefined
  turnRunning?: boolean | undefined
  draining?: boolean | undefined
  pending?:
    | { instructions?: string | undefined; auto?: { percent: number } | undefined }
    | undefined
  log?: RecordingLog | undefined
  window?: number | undefined
  settings?: Partial<RotationSettings> | undefined
  threadKind?: EContextThreadKind | undefined
  trace?: TracePort | undefined
  drafts?: readonly EventDraft[] | undefined
}): { rotation: HeldRotation; appended: readonly unknown[]; events: RecordEvent[] } => {
  const appended: unknown[] = []
  const events: RecordEvent[] = [
    userSaidEvent(),
    usageEvent({ used: args.used, window: args.window ?? 1_000 }),
  ]
  if (args.pending !== undefined) events.push(pendingEvent(args.pending))
  const stamped = (draft: EventDraft): RecordEvent =>
    ({
      ...draft,
      seq: (events.at(-1)?.seq ?? 0) + 1,
      id: `event-${events.length}`,
      threadId: THREAD_ID,
      runId: toRunId('run-3'),
      epoch: 1,
      at: EVENT_AT,
    }) as unknown as RecordEvent
  for (const draft of args.drafts ?? []) events.push(stamped(draft))
  const record: HeldRotationRecord = {
    threadId: THREAD_ID,
    eventCache: () => ({
      ...fakeEventCache({ events: () => events }),
      loopsReady: () => Promise.resolve(),
      visibleLoopEvents: () => events,
    }),
    append: async ({ drafts }: { drafts: readonly EventDraft[] }) => {
      for (const draft of drafts) {
        appended.push(draft)
        events.push(stamped(draft))
      }
      return []
    },
  } as unknown as HeldRotationRecord
  return {
    rotation: new HeldRotation({
      record: () => record,
      runtime: () => ({
        model: args.model,
        rotation: { autoRotateAtPercent: args.atPercent, ...args.settings },
        trace: args.trace,
      }),
      ids: new SequentialIds(),
      runningAgents: args.runningAgents ?? (() => []),
      turnRunning: () => args.turnRunning === true,
      draining: () => args.draining === true,
      ...(args.log === undefined ? {} : { log: args.log }),
      ...(args.threadKind === undefined ? {} : { threadKind: args.threadKind }),
    }),
    appended,
    events,
  }
}
