import {
  EEntryKind,
  EMcpTaskEndingTone,
  type PrEventEntry,
  type SandboxWakeEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { ENoticeAction, ENoticeTone, ETranscriptKind } from './transcript-kind'
import { wakeNoticeFieldsOf } from './transcript-wake'

export type NoticeContext = {
  id: string
  label: string
  content: string
  superseded: boolean
  removed: boolean
  note?: string
}

export type NoticeCopy = { label: string; text: string }

export type NoticeItem = {
  kind: ETranscriptKind.Notice
  id: string
  title: string
  body: string
  emptyNote?: string
  tone: ENoticeTone
  contexts?: NoticeContext[]
  action?: ENoticeAction | undefined
  shellEnded?: true
  working?: boolean
  copy?: NoticeCopy
  at?: string | undefined
  wake?: SandboxWakeEntry
  wakeLatest?: boolean
}

const MCP_TASK_TONE: Record<EMcpTaskEndingTone, ENoticeTone> = {
  [EMcpTaskEndingTone.Ok]: ENoticeTone.Ok,
  [EMcpTaskEndingTone.Failed]: ENoticeTone.Failed,
  [EMcpTaskEndingTone.Quiet]: ENoticeTone.Quiet,
  [EMcpTaskEndingTone.Attention]: ENoticeTone.Attention,
}

const PRINTED_NOTHING = 'printed nothing'
const MATCHED_NOTHING = 'matched nothing'
const NOTICED_PREFIX = 'Atlas noticed — '

const toneOfFailed = (failed: boolean): ENoticeTone =>
  failed ? ENoticeTone.Failed : ENoticeTone.Ok

type NoticeFields = Omit<NoticeItem, 'kind' | 'id'>

const noticeOf = (args: { id: string; fields: NoticeFields }): NoticeItem => ({
  kind: ETranscriptKind.Notice,
  id: args.id,
  ...args.fields,
})

function shellNoticeOf(entry: TranscriptEntry): NoticeFields | null {
  switch (entry.kind) {
    case EEntryKind.BackgroundShellEnded:
      return {
        title: entry.text,
        body: entry.output,
        emptyNote: PRINTED_NOTHING,
        tone: toneOfFailed(entry.failed),
        ...(entry.failed ? {} : { shellEnded: true as const }),
      }
    case EEntryKind.ServiceEnded:
      return {
        title: entry.text,
        body: entry.output,
        emptyNote: PRINTED_NOTHING,
        tone: toneOfFailed(entry.failed),
      }
    case EEntryKind.BackgroundShellAwaitingInput:
      return {
        title: entry.text,
        body: entry.output,
        emptyNote: PRINTED_NOTHING,
        tone: ENoticeTone.Failed,
      }
    case EEntryKind.BackgroundShellMatched:
      return {
        title: entry.text,
        body: entry.output,
        emptyNote: MATCHED_NOTHING,
        tone: ENoticeTone.Ok,
      }
    case EEntryKind.BackgroundShellStillRunning:
      return {
        title: entry.text,
        body: entry.output,
        emptyNote: PRINTED_NOTHING,
        tone: ENoticeTone.Ok,
      }
    default:
      return null
  }
}

function fieldsOf(entry: TranscriptEntry): NoticeFields | null {
  switch (entry.kind) {
    case EEntryKind.McpTaskEnded:
      return {
        title: entry.text,
        body: entry.opens ? entry.output : '',
        tone: MCP_TASK_TONE[entry.tone],
      }
    case EEntryKind.SystemNotice:
      return {
        title: `${NOTICED_PREFIX}${entry.text}`,
        body: entry.content,
        tone: ENoticeTone.Quiet,
      }
    case EEntryKind.PodOom:
      return {
        title: entry.text,
        body: entry.command ?? '',
        tone: ENoticeTone.Failed,
        action: ENoticeAction.ChangePodSize,
      }
    case EEntryKind.ModelFellBack:
      return { title: entry.text, body: entry.content, tone: ENoticeTone.Attention }
    case EEntryKind.HistoryCompacted:
      return entry.automatic === true
        ? {
            title: 'Older context summarized automatically',
            body: entry.text,
            tone: ENoticeTone.Quiet,
          }
        : { title: entry.text, body: '', tone: ENoticeTone.Quiet }
    case EEntryKind.OperatorInput:
    case EEntryKind.RotationPending:
      return { title: entry.text, body: '', tone: ENoticeTone.Quiet }
    case EEntryKind.SandboxNotice: {
      const [title = '', ...rest] = entry.text.split('\n\n')
      return {
        title,
        body: rest.join('\n\n'),
        tone: entry.failed ? ENoticeTone.Attention : ENoticeTone.Quiet,
      }
    }
    case EEntryKind.SandboxWake:
      return wakeNoticeFieldsOf(entry)
    case EEntryKind.SystemContext:
      return {
        title: entry.text,
        body: '',
        tone: ENoticeTone.Quiet,
        contexts: entry.items.map((item) => ({
          id: item.key,
          label: item.label,
          content: item.content,
          superseded: item.superseded,
          removed: item.removed,
        })),
      }
    default:
      return shellNoticeOf(entry)
  }
}

const FAILED_NOTE = 'failed'

const attentionOf = (count: number): string =>
  count === 0 ? '' : `, ${count} ${count === 1 ? 'needs' : 'need'} attention`

export function prNoticeItemOf(entries: PrEventEntry[]): NoticeItem | null {
  const [first] = entries
  if (first === undefined) return null
  if (entries.length === 1) {
    return noticeOf({
      id: first.key,
      fields: {
        title: first.text,
        body: first.body,
        tone: toneOfFailed(first.failed),
      },
    })
  }
  const failedCount = entries.filter((entry) => entry.failed).length
  return noticeOf({
    id: first.key,
    fields: {
      title: `PR #${first.prNumber}: ${entries.length} updates${attentionOf(failedCount)}`,
      body: '',
      tone: toneOfFailed(failedCount > 0),
      contexts: entries.map((entry) => ({
        id: entry.key,
        label: entry.text,
        content: entry.body,
        superseded: false,
        removed: false,
        ...(entry.failed ? { note: FAILED_NOTE } : {}),
      })),
    },
  })
}

export function noticeItemOf(entry: TranscriptEntry): NoticeItem | null {
  if (entry.kind === EEntryKind.PrEvent) return prNoticeItemOf([entry])
  const fields = fieldsOf(entry)
  return fields === null ? null : noticeOf({ id: entry.key, fields })
}
