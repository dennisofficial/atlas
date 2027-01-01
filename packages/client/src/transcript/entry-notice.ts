import { EMcpTaskEndingTone } from './mcp-task-ended-line'
import { EEntryKind, type TranscriptEntry } from './transcript-model'

export enum ENoticeTone {
  Ok = 'ok',
  Failed = 'failed',
  Attention = 'attention',
  Quiet = 'quiet',
}

export type EntryNotice = {
  title: string
  body: string
  tone: ENoticeTone
  markdown?: true
  shellEnded?: true
}

const NOTICED_PREFIX = 'Atlas noticed — '

const MCP_TASK_TONE: Record<EMcpTaskEndingTone, ENoticeTone> = {
  [EMcpTaskEndingTone.Ok]: ENoticeTone.Ok,
  [EMcpTaskEndingTone.Failed]: ENoticeTone.Failed,
  [EMcpTaskEndingTone.Attention]: ENoticeTone.Attention,
  [EMcpTaskEndingTone.Quiet]: ENoticeTone.Quiet,
}

export const noticeToneOfFailed = (failed: boolean): ENoticeTone =>
  failed ? ENoticeTone.Failed : ENoticeTone.Ok

export function entryNoticeOf(entry: TranscriptEntry): EntryNotice | null {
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
          ? 'Context above summarized automatically'
          : 'Context above summarized',
        body: entry.text,
        markdown: true,
        tone: ENoticeTone.Quiet,
      }
    case EEntryKind.SystemContext:
    case EEntryKind.OperatorInput:
    case EEntryKind.RotationPending:
    case EEntryKind.SummaryWritten:
      return { title: entry.text, body: '', tone: ENoticeTone.Quiet }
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
        tone: noticeToneOfFailed(entry.failed),
        ...(entry.failed ? {} : { shellEnded: true as const }),
      }
    case EEntryKind.ServiceEnded:
      return { title: entry.text, body: entry.output, tone: noticeToneOfFailed(entry.failed) }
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
    case EEntryKind.ModelFellBack:
      return { title: entry.text, body: entry.content, tone: ENoticeTone.Attention }
    case EEntryKind.PrEvent:
      return { title: entry.text, body: entry.body, tone: noticeToneOfFailed(entry.failed) }
    case EEntryKind.PodOom:
      return { title: entry.text, body: entry.command ?? '', tone: ENoticeTone.Failed }
    default:
      return null
  }
}
