import {
  EEntryKind,
  EMcpTaskEndingTone,
  EWakeRowAction,
  EWakeRowTone,
  type FilesChanged,
  type PodStartFacts,
  type SandboxWakeEntry,
  type TranscriptEntry,
  wakeRowViewOf,
} from '@dltech/atlas-client/transcript'
import { settledRequestTitleOf } from '@dltech/atlas-plugin-operator/client'

export enum ENoticeTone {
  Ok = 'ok',
  Failed = 'failed',
  Attention = 'attention',
  Quiet = 'quiet',
}

const NOTICED_PREFIX = 'Atlas noticed — '

const toneOfFailed = (failed: boolean): ENoticeTone =>
  failed ? ENoticeTone.Failed : ENoticeTone.Ok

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

const MCP_TASK_TONE: Record<EMcpTaskEndingTone, ENoticeTone> = {
  [EMcpTaskEndingTone.Ok]: ENoticeTone.Ok,
  [EMcpTaskEndingTone.Failed]: ENoticeTone.Failed,
  [EMcpTaskEndingTone.Attention]: ENoticeTone.Attention,
  [EMcpTaskEndingTone.Quiet]: ENoticeTone.Quiet,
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
  const quiet: NoticeFields = { title: entry.text, body: '', tone: ENoticeTone.Quiet }
  switch (entry.kind) {
    case EEntryKind.SystemNotice:
      return {
        title: `${NOTICED_PREFIX}${entry.text}`,
        body: entry.content,
        tone: ENoticeTone.Quiet,
      }
    case EEntryKind.HistoryCompacted:
      return {
        title: entry.automatic
          ? 'Older context summarized automatically'
          : 'Older context summarized',
        body: entry.text,
        markdown: true,
        tone: ENoticeTone.Quiet,
      }
    case EEntryKind.SystemContext:
    case EEntryKind.OperatorInput:
    case EEntryKind.TldrWritten:
    case EEntryKind.RotationPending:
      return quiet
    case EEntryKind.SandboxWake:
      return wakeNoticeFieldsOf({
        entry,
        now: args.now,
        pod: args.pod ?? NO_POD,
        latest: args.latest === true,
      })
    case EEntryKind.SandboxNotice: {
      const [title = '', ...rest] = entry.text.split('\n\n')
      return {
        title,
        body: rest.join('\n\n'),
        tone: entry.failed ? ENoticeTone.Attention : ENoticeTone.Quiet,
      }
    }
    case EEntryKind.BackgroundShellEnded:
      return {
        title: entry.text,
        body: entry.output,
        tone: toneOfFailed(entry.failed),
        ...(entry.failed ? {} : { shellEnded: true as const }),
      }
    case EEntryKind.ServiceEnded:
      return { title: entry.text, body: entry.output, tone: toneOfFailed(entry.failed) }
    case EEntryKind.McpTaskEnded:
      return {
        title: entry.text,
        body: entry.opens ? entry.output : '',
        tone: MCP_TASK_TONE[entry.tone],
      }
    case EEntryKind.BackgroundShellAwaitingInput:
      return { title: entry.text, body: entry.output, tone: ENoticeTone.Failed }
    case EEntryKind.BackgroundShellMatched:
    case EEntryKind.BackgroundShellStillRunning:
      return { title: entry.text, body: entry.output, tone: ENoticeTone.Ok }
    case EEntryKind.AgentEnded:
      return {
        title: entry.text,
        body: entry.report,
        tone: toneOfFailed(entry.failed),
        ...(entry.files === undefined ? {} : { files: entry.files }),
      }
    case EEntryKind.AgentReported:
      return { title: entry.text, body: entry.report, tone: ENoticeTone.Ok }
    case EEntryKind.ModelFellBack:
      return { title: entry.text, body: entry.content, tone: ENoticeTone.Attention }
    case EEntryKind.PrEvent:
      return { title: entry.text, body: entry.body, tone: toneOfFailed(entry.failed) }
    case EEntryKind.OperatorRequest:
      return entry.state === 'pending'
        ? null
        : {
            title: settledRequestTitleOf(entry.state),
            body: entry.reason ?? entry.prompt,
            tone: entry.state === 'failed' ? ENoticeTone.Failed : ENoticeTone.Quiet,
          }
    case EEntryKind.PodOom:
      return { title: entry.text, body: entry.command ?? '', tone: ENoticeTone.Failed }
    default:
      return quiet
  }
}
