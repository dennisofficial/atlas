import {
  EContextThreadKind,
  type ClassifierPort,
  type ClassifierStatus,
  type Event,
  type IdPort,
  type ModelPort,
  type RecordEvent,
  type RotationSettings,
  type VisibilityState,
} from '@dltech/atlas-core'
import type { LogPort, TracePort } from '@dltech/atlas-observability'

import type { SessionRecord } from './record/record-adapter'

export type AutoSummaryCache = {
  visibleRecords(): readonly RecordEvent[]
  visibleLoopEvents(): readonly Event[]
  windowEvents(): readonly RecordEvent[]
  hostState(): { visibility: VisibilityState }
  ready(): Promise<void>
}

export type AutoSummaryRecord = {
  threadId: SessionRecord['threadId']
  eventCache(): AutoSummaryCache
  append: SessionRecord['append']
}

export type AutoSummaryRuntime = {
  model: ModelPort
  rotation: RotationSettings
  trace?: TracePort | undefined
  classifier?: ClassifierPort | undefined
  classifierStatus?: ClassifierStatus | undefined
}

export type AutoSummaryArgs = {
  record(): AutoSummaryRecord | undefined
  runtime(): AutoSummaryRuntime | undefined
  ids: IdPort
  threadKind(): EContextThreadKind
  log?: LogPort | undefined
  signal?: AbortSignal | undefined
  settled?: (() => void) | undefined
}

export type Reading = { used: number | null; window: number | null }
