import { type Attachment, ESandboxWakeState, isTeammateType } from '@dltech/atlas-core'
import {
  EEntryKind,
  type PodStartFacts,
  type SandboxWakeEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { type NoticeFields, noticeFieldsOf } from './notice-fields'
import { ERowKind, type NoticeRow, type WakeWaiting } from './row-types'

const isBlank = (fields: { title: string; body: string }): boolean =>
  fields.title.trim().length === 0 && fields.body.trim().length === 0

const reportAttachmentsOf = (entry: TranscriptEntry): { attachments?: readonly Attachment[] } => {
  if (entry.kind !== EEntryKind.AgentReported && entry.kind !== EEntryKind.AgentEnded) return {}
  return entry.attachments.length === 0 ? {} : { attachments: entry.attachments }
}

const isSubagentReport = (entry: TranscriptEntry): boolean => {
  if (entry.kind !== EEntryKind.AgentReported && entry.kind !== EEntryKind.AgentEnded) return false
  return !isTeammateType(entry.agentType)
}

const reportAgentIdOf = (entry: TranscriptEntry): string | undefined => {
  if (entry.kind !== EEntryKind.AgentReported && entry.kind !== EEntryKind.AgentEnded)
    return undefined
  return isTeammateType(entry.agentType) ? undefined : entry.agentId
}

const noticeOf = (args: {
  id: string
  at: string | undefined
  fields: NoticeFields
  report: boolean
  agentId?: string | undefined
  attachments?: readonly Attachment[] | undefined
}): NoticeRow => ({
  kind: ERowKind.Notice,
  id: args.id,
  at: args.at,
  title: args.fields.title,
  body: args.fields.body,
  tone: args.fields.tone,
  ...(args.fields.markdown ? { markdown: true as const } : {}),
  ...(args.report ? { report: true as const } : {}),
  ...(args.agentId === undefined ? {} : { agentId: args.agentId }),
  ...(args.fields.working === undefined ? {} : { working: true as const }),
  ...(args.fields.copyText === undefined ? {} : { copyText: args.fields.copyText }),
  ...(args.fields.retry === undefined ? {} : { retry: true as const }),
  ...(args.fields.replacePod === undefined ? {} : { replacePod: true as const }),
  ...(args.fields.shellEnded === undefined ? {} : { shellEnded: true as const }),
  ...(args.attachments === undefined ? {} : { attachments: args.attachments }),
  ...(args.fields.files === undefined ? {} : { files: args.fields.files }),
})

const waitingOf = (args: {
  entry: TranscriptEntry
  pod: PodStartFacts | undefined
  latest: boolean | undefined
}): WakeWaiting | undefined => {
  const { entry } = args
  if (entry.kind !== EEntryKind.SandboxWake) return undefined
  if (entry.state !== ESandboxWakeState.Waking) return undefined
  return { entry, pod: args.pod, latest: args.latest === true }
}

const startedAtOf = (entry: SandboxWakeEntry): number => {
  const started = Date.parse(entry.startedAt)
  return Number.isNaN(started) ? 0 : started
}

export const noticeRowOf = (args: {
  entry: TranscriptEntry
  at: string | undefined
  pod?: PodStartFacts | undefined
  latest?: boolean | undefined
}): NoticeRow | null => {
  const waiting = waitingOf({ entry: args.entry, pod: args.pod, latest: args.latest })
  const fields = noticeFieldsOf({
    entry: args.entry,
    now: waiting === undefined ? 0 : startedAtOf(waiting.entry),
    ...(args.pod === undefined ? {} : { pod: args.pod }),
    latest: args.latest === true,
  })
  const { attachments } = reportAttachmentsOf(args.entry)
  if (fields === null) return null
  if (isBlank(fields) && attachments === undefined) return null
  const row = noticeOf({
    id: args.entry.key,
    at: args.at,
    fields,
    report: isSubagentReport(args.entry),
    agentId: reportAgentIdOf(args.entry),
    attachments,
  })
  return waiting === undefined ? row : { ...row, wakeWaiting: waiting }
}
