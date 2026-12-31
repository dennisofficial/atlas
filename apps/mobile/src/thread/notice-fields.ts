import {
  EEntryKind,
  ENoticeTone,
  EWakeRowAction,
  EWakeRowTone,
  entryNoticeOf,
  type FilesChanged,
  noticeToneOfFailed,
  type PodStartFacts,
  type SandboxWakeEntry,
  type TranscriptEntry,
  wakeRowViewOf,
} from '@dltech/atlas-client/transcript'
import { settledRequestTitleOf } from '@dltech/atlas-plugin-operator/client'

export { ENoticeTone }

export type NoticeFields = {
  title: string
  body: string
  markdown?: true
  tone: ENoticeTone
  working?: true
  copyText?: string
  retry?: true
  replacePod?: true
  shellEnded?: true
  files?: FilesChanged
}

const WAKE_TONE: Record<EWakeRowTone, ENoticeTone> = {
  [EWakeRowTone.Quiet]: ENoticeTone.Quiet,
  [EWakeRowTone.Ok]: ENoticeTone.Ok,
  [EWakeRowTone.Attention]: ENoticeTone.Attention,
  [EWakeRowTone.Failed]: ENoticeTone.Failed,
}

const NO_POD: PodStartFacts = {
  phase: undefined,
  sandboxReason: undefined,
  agent37Status: undefined,
}

const wakeNoticeFieldsOf = (args: {
  entry: SandboxWakeEntry
  now: number
  pod: PodStartFacts
  latest: boolean
}): NoticeFields => {
  const row = wakeRowViewOf({
    entry: args.entry,
    latest: args.latest,
    pod: args.pod,
    now: args.now,
  })
  return {
    title: row.title,
    body: row.body,
    tone: WAKE_TONE[row.tone],
    ...(row.working ? { working: true as const } : {}),
    ...(row.report === undefined || row.report === '' ? {} : { copyText: row.report }),
    ...(row.action === EWakeRowAction.Retry ? { retry: true as const } : {}),
    ...(row.replacePod ? { replacePod: true as const } : {}),
  }
}

export function noticeFieldsOf(args: {
  entry: TranscriptEntry
  now: number
  pod?: PodStartFacts | undefined
  latest?: boolean | undefined
}): NoticeFields | null {
  const { entry } = args
  switch (entry.kind) {
    case EEntryKind.SandboxWake:
      return wakeNoticeFieldsOf({
        entry,
        now: args.now,
        pod: args.pod ?? NO_POD,
        latest: args.latest === true,
      })
    case EEntryKind.AgentEnded:
      return {
        title: entry.text,
        body: entry.report,
        tone: noticeToneOfFailed(entry.failed),
        ...(entry.files === undefined ? {} : { files: entry.files }),
      }
    case EEntryKind.AgentReported:
      return { title: entry.text, body: entry.report, tone: ENoticeTone.Ok }
    case EEntryKind.OperatorRequest:
      return entry.state === 'pending'
        ? null
        : {
            title: settledRequestTitleOf(entry.state),
            body: entry.reason ?? entry.prompt,
            tone: entry.state === 'failed' ? ENoticeTone.Failed : ENoticeTone.Quiet,
          }
    default:
      return entryNoticeOf(entry) ?? { title: entry.text, body: '', tone: ENoticeTone.Quiet }
  }
}
