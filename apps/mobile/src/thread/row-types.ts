import type { Attachment } from '@dltech/atlas-core'
import type {
  BrowserGroup,
  EEntryKind,
  FilesChanged,
  PodStartFacts,
  SandboxWakeEntry,
  SpawnItem,
  ToolRun,
  WorkSegmentSummary,
} from '@dltech/atlas-client/transcript'

import type { ENoticeTone } from './notice-fields'
import type { ToolPictureView } from './tool-pictures'

export enum ERowKind {
  Message = 'message',
  Work = 'work',
  Browser = 'browser',
  Spawn = 'spawn',
  Shell = 'shell',
  SpawnGroup = 'spawn-group',
  Notice = 'notice',
  Images = 'images',
  SignIn = 'sign-in',
  Fold = 'fold',
  FoldCollapse = 'fold-collapse',
  Rotation = 'rotation',
}

export enum EMessageAuthor {
  You = 'you',
  Atlas = 'atlas',
}

export type CommandRow = { text: string; name: string }

export type MessageRow = {
  kind: ERowKind.Message
  id: string
  author: EMessageAuthor
  at: string | undefined
  text: string
  streaming: boolean
  stopped?: true
  report?: true
  steer: boolean
  staged?: boolean
  attachments: readonly Attachment[]
  command?: CommandRow | undefined
  sender?: string
  senderSessionId?: string | null
  caption?: string
}

export type SessionNameOf = (sessionId: string) => string | undefined

export type ThoughtItem = {
  kind: EEntryKind.ModelThought
  id: string
  text: string
  streaming: boolean
  stopped: boolean
}

export type ToolsItem = {
  kind: EEntryKind.ToolsRan
  id: string
  run: ToolRun
  streaming: boolean
}

export type WorkItem = ThoughtItem | ToolsItem

export type WorkRow = {
  kind: ERowKind.Work
  id: string
  items: readonly WorkItem[]
  summary: WorkSegmentSummary
  running: boolean
  durationMs: number | undefined
  startedAt: string | undefined
  endedAt: string | undefined
  startsCollapsed?: true
}

export type BrowserRow = {
  kind: ERowKind.Browser
  id: string
  at: string | undefined
  group: BrowserGroup
  open: boolean
}

export type SpawnRow = SpawnItem & { kind: ERowKind.Spawn }

export type ShellRow = {
  kind: ERowKind.Shell
  id: string
  command: string
  description: string | undefined
  tone: 'running' | 'done' | 'failed'
  at: string | undefined
  endedAt: string | undefined
}

export type CardRow = SpawnRow | ShellRow

export type SpawnGroupRow = {
  kind: ERowKind.SpawnGroup
  id: string
  members: readonly CardRow[]
  open: boolean
  running: boolean
  failed: boolean
}

export type NoticeRow = {
  kind: ERowKind.Notice
  id: string
  at: string | undefined
  title: string
  body: string
  tone: ENoticeTone
  working?: true
  copyText?: string
  retry?: true
  replacePod?: true
  attachments?: readonly Attachment[]
  files?: FilesChanged
  report?: true
  agentId?: string
  request?: true
  shellEnded?: true
  wakeWaiting?: WakeWaiting
}

export type WakeWaiting = {
  entry: SandboxWakeEntry
  pod: PodStartFacts | undefined
  latest: boolean
}

export type ImagesRow = {
  kind: ERowKind.Images
  id: string
  images: readonly ToolPictureView[]
}

export type SignInRow = {
  kind: ERowKind.SignIn
  id: string
  at: string | undefined
  subject: string
  title: string
  sessionId: string
  url: string
  result: 'connected' | 'failed' | undefined
  reason: string | undefined
}

export type FoldRow = {
  kind: ERowKind.Fold
  id: string
  open: boolean
  label: string
  files: FilesChanged | null
  hiddenFrom?: string
  hiddenTo?: string
}

export type FoldCollapseRow = {
  kind: ERowKind.FoldCollapse
  id: string
  foldId: string
}

export type RotationRow = {
  kind: ERowKind.Rotation
  id: string
  at: string | undefined
  text: string
  handoff: string
  instructions?: string
}

export type ThreadRow =
  | MessageRow
  | WorkRow
  | BrowserRow
  | SpawnRow
  | ShellRow
  | SpawnGroupRow
  | NoticeRow
  | ImagesRow
  | SignInRow
  | FoldRow
  | FoldCollapseRow
  | RotationRow
