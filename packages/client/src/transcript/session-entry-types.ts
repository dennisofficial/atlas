import type { ESandboxWakeFailure, ESandboxWakeStage, ESandboxWakeState } from '@dltech/atlas-core'

import type { EAuthor, EEntryKind } from './entry-kinds'

export type HistoryCompactedEntry = {
  kind: EEntryKind.HistoryCompacted
  author: EAuthor.Model
  key: string
  text: string
  compactedEntries: number
  automatic?: boolean | undefined
}

export type SummaryWrittenEntry = {
  kind: EEntryKind.SummaryWritten
  author: EAuthor.Model
  key: string
  text: string
}

export type ModelFellBackEntry = {
  kind: EEntryKind.ModelFellBack
  author: EAuthor.Model
  key: string
  text: string
  content: string
}

export type TurnEndedEntry = {
  kind: EEntryKind.TurnEnded
  author: EAuthor.Model
  key: string
  text: string
  durationMs: number
  outputTokens: number
  endedAt: string
  interrupted: boolean
}

export type SandboxNoticeEntry = {
  kind: EEntryKind.SandboxNotice
  author: EAuthor.Model
  key: string
  text: string
  failed: boolean
}

export type SandboxWakeEntry = {
  kind: EEntryKind.SandboxWake
  author: EAuthor.Model
  key: string
  text: string
  state: ESandboxWakeState
  provider: string
  startedAt: string
  stage: ESandboxWakeStage
  sleptForMs: number | undefined
  durationMs: number | undefined
  reason: string | undefined
  report: string | undefined
  failure: ESandboxWakeFailure | undefined
  sandboxReason: string | undefined
}

export type RotatedEntry = {
  kind: EEntryKind.Rotated
  author: EAuthor.Model
  key: string
  text: string
  handoff: string
  instructions?: string | undefined
}

export type RotationPendingEntry = {
  kind: EEntryKind.RotationPending
  author: EAuthor.Model
  key: string
  text: string
}

export type SystemContextItem = {
  key: string
  label: string
  content: string
  superseded: boolean
  removed: boolean
}

export type SystemContextEntry = {
  kind: EEntryKind.SystemContext
  author: EAuthor.Model
  key: string
  text: string
  items: readonly SystemContextItem[]
}

export type SystemNoticeEntry = {
  kind: EEntryKind.SystemNotice
  author: EAuthor.Model
  key: string
  text: string
  content: string
}

export type PrEventEntry = {
  kind: EEntryKind.PrEvent
  author: EAuthor.Model
  key: string
  text: string
  body: string
  failed: boolean
  repo: string
  prNumber: number
}
