import type { Attachment, PodOomKills } from '@dltech/atlas-core'
import type { FilesChanged } from '@dltech/atlas-tool-view'

import type { EAuthor, EEntryKind } from './entry-kinds'
import type { EMcpTaskEndingTone } from './mcp-task-ended-line'

export type BackgroundShellAwaitingInputEntry = {
  kind: EEntryKind.BackgroundShellAwaitingInput
  author: EAuthor.Model
  key: string
  text: string
  shellId: string
  output: string
}

export type BackgroundShellEndedEntry = {
  kind: EEntryKind.BackgroundShellEnded
  author: EAuthor.Model
  key: string
  text: string
  shellId: string
  output: string
  failed: boolean
}

export type BackgroundShellMatchedEntry = {
  kind: EEntryKind.BackgroundShellMatched
  author: EAuthor.Model
  key: string
  text: string
  shellId: string
  output: string
}

export type BackgroundShellStillRunningEntry = {
  kind: EEntryKind.BackgroundShellStillRunning
  author: EAuthor.Model
  key: string
  text: string
  shellId: string
  output: string
}

export type ServiceEndedEntry = {
  kind: EEntryKind.ServiceEnded
  author: EAuthor.Model
  key: string
  text: string
  serviceId: string
  output: string
  failed: boolean
}

export type McpTaskEndedEntry = {
  kind: EEntryKind.McpTaskEnded
  author: EAuthor.Model
  key: string
  text: string
  server: string
  tool: string
  toolCallId: string
  tone: EMcpTaskEndingTone
  output: string
  opens: boolean
  failed: boolean
}

export type PodOomEntry = {
  kind: EEntryKind.PodOom
  author: EAuthor.Model
  key: string
  text: string
  command: string | undefined
  kills: PodOomKills
}

export type AgentEndedEntry = {
  kind: EEntryKind.AgentEnded
  author: EAuthor.Model
  key: string
  text: string
  caption: string
  agentId: string
  agentType: string
  report: string
  attachments: readonly Attachment[]
  failed: boolean
  files?: FilesChanged
}

export type AgentReportedEntry = {
  kind: EEntryKind.AgentReported
  author: EAuthor.Model
  key: string
  text: string
  caption: string
  agentId: string
  agentType: string
  report: string
  attachments: readonly Attachment[]
}
