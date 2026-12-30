import type { WorkSegmentSummary } from '@dltech/atlas-client/transcript'

import type { ReportItem, SpawnItem } from './transcript-agents'
import type { TranscriptRow } from './transcript-item-types'
import type { ETranscriptKind } from './transcript-kind'

export type ItemOf<TKind extends ETranscriptKind> = Extract<TranscriptRow, { kind: TKind }>
export type AgentItem = ItemOf<ETranscriptKind.Agent>
export type WorkItem = ItemOf<ETranscriptKind.Thought> | ItemOf<ETranscriptKind.Tools>
export type TurnItem = WorkItem | AgentItem | ItemOf<ETranscriptKind.Browser>

export enum ETurnKind {
  User = 'user',
  Agent = 'agent',
  AgentSaid = 'agent-said',
  Report = 'report',
  Notice = 'notice',
  SignIn = 'sign-in',
  Request = 'request',
  Rotation = 'rotation',
}

export enum ESegmentKind {
  Work = 'work',
  Message = 'message',
  Browser = 'browser',
}

export type WorkSegment = {
  kind: ESegmentKind.Work
  id: string
  items: WorkItem[]
  summary: WorkSegmentSummary
  running: boolean
  startedAt?: string
  endedAt?: string
}

export type MessageSegment = {
  kind: ESegmentKind.Message
  id: string
  item: AgentItem
  final: boolean
}

export type BrowserSegment = {
  kind: ESegmentKind.Browser
  id: string
  item: ItemOf<ETranscriptKind.Browser>
  open: boolean
  at?: string
}

export type Segment = WorkSegment | MessageSegment | BrowserSegment

export type UserTurn = {
  kind: ETurnKind.User
  id: string
  item: ItemOf<ETranscriptKind.User>
}

export type AgentSaidTurn = {
  kind: ETurnKind.AgentSaid
  id: string
  item: AgentItem
}

export type ReportTurn = {
  kind: ETurnKind.Report
  id: string
  item: ReportItem
}

export type AgentTurn = {
  kind: ETurnKind.Agent
  id: string
  segments: Segment[]
  spawns: SpawnItem[]
  running: boolean
  fast?: true
}

export type NoticeTurn = {
  kind: ETurnKind.Notice
  id: string
  item: ItemOf<ETranscriptKind.Notice>
}

export type SignInTurn = {
  kind: ETurnKind.SignIn
  id: string
  item: ItemOf<ETranscriptKind.SignIn>
}

export type RequestTurn = {
  kind: ETurnKind.Request
  id: string
  item: ItemOf<ETranscriptKind.Request>
}

export type RotationTurn = {
  kind: ETurnKind.Rotation
  id: string
  item: ItemOf<ETranscriptKind.Rotation>
}

export type Turn =
  | UserTurn
  | AgentSaidTurn
  | ReportTurn
  | NoticeTurn
  | SignInTurn
  | RequestTurn
  | RotationTurn
  | AgentTurn
