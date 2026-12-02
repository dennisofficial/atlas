import { SequentialIds } from '@dltech/atlas-agent/testing'
import { toRunId, toThreadId, type ModelPort, type RecordEvent } from '@dltech/atlas-core'
import { ELogSeverity, LogPort, type LogEntry } from '@dltech/atlas-observability'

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

const usageEvent = (used: number): RecordEvent =>
  ({
    type: 'assistant-said',
    seq: 1,
    id: 'event-1',
    threadId: THREAD_ID,
    runId: toRunId('run-1'),
    epoch: 1,
    at: EVENT_AT,
    parts: [{ type: 'text', text: 'work so far' }],
    usage: { inputTokens: used, outputTokens: 0, contextWindow: 1_000 },
  }) as unknown as RecordEvent

export const rotationOver = (args: {
  used: number
  atPercent: number
  model: ModelPort
  runningChildren?: (() => number) | undefined
  log?: RecordingLog | undefined
}): { rotation: HeldRotation; appended: readonly unknown[] } => {
  const appended: unknown[] = []
  const events = [userSaidEvent(), usageEvent(args.used)]
  const record: HeldRotationRecord = {
    threadId: THREAD_ID,
    eventCache: () => ({
      ...fakeEventCache({ events: () => events }),
      visibleLoopEvents: () => events,
    }),
    append: async ({ drafts }: { drafts: readonly unknown[] }) => {
      appended.push(...drafts)
      return []
    },
  } as unknown as HeldRotationRecord
  return {
    rotation: new HeldRotation({
      record: () => record,
      runtime: () => ({ model: args.model, rotation: { autoRotateAtPercent: args.atPercent } }),
      ids: new SequentialIds(),
      runningChildren: args.runningChildren ?? (() => 0),
      ...(args.log === undefined ? {} : { log: args.log }),
    }),
    appended,
  }
}
