import type { BrowserGroup, OperatorRequestState } from '@dltech/atlas-client/transcript'
import type { Attachment, ConsumedCommand, ResumePoint } from '@dltech/atlas-core'

import type { ReportItem, SpawnItem } from './transcript-agents'
import type { ETranscriptKind } from './transcript-kind'
import type { NoticeItem } from './transcript-notices'
import type { ToolCallItem } from './transcript-tools'

type Timed = { at?: string | undefined }

export type TranscriptItem = Timed &
  (
    | {
        kind: ETranscriptKind.User
        id: string
        text: string
        steer?: true
        attachments?: readonly Attachment[]
        command?: ConsumedCommand | undefined
        clientId?: string | undefined
      }
    | {
        kind: ETranscriptKind.Agent
        id: string
        text: string
        streaming: boolean
        fast?: true
        stopped?: true
        resume?: ResumePoint | null
        sender?: string
        attachments?: readonly Attachment[]
      }
    | {
        kind: ETranscriptKind.Thought
        id: string
        text: string
        streaming: boolean
        heldOpen: boolean
        stopped?: true
        resume?: ResumePoint | null
      }
    | { kind: ETranscriptKind.Tools; id: string; calls: ToolCallItem[] }
    | { kind: ETranscriptKind.Browser; id: string; group: BrowserGroup }
    | SignInItem
    | RequestItem
    | RotationItem
    | NoticeItem
  )

export type SignInItem = {
  kind: ETranscriptKind.SignIn
  id: string
  text: string
  subject: string
  title: string
  sessionId: string
  url: string
  result?: 'connected' | 'failed' | undefined
  reason?: string | undefined
}

export type RotationItem = {
  kind: ETranscriptKind.Rotation
  id: string
  text: string
  handoff: string
  instructions?: string | undefined
}

export type RequestItem = {
  kind: ETranscriptKind.Request
  id: string
  text: string
  callId: string
  prompt: string
  state: OperatorRequestState
  shellId?: string | undefined
  path?: string | undefined
  bytes?: number | undefined
  reason?: string | undefined
}

export type TranscriptRow = TranscriptItem | SpawnItem | ReportItem
