import {
  EEntryKind,
  entryNoticeOf,
  noticeToneOfFailed,
  type PrEventEntry,
  type SandboxWakeEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { ENoticeAction, type ENoticeTone, ETranscriptKind } from './transcript-kind'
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
  markdown?: true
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

const PRINTED_NOTHING = 'printed nothing'
const MATCHED_NOTHING = 'matched nothing'

type NoticeFields = Omit<NoticeItem, 'kind' | 'id'>

const noticeOf = (args: { id: string; fields: NoticeFields }): NoticeItem => ({
  kind: ETranscriptKind.Notice,
  id: args.id,
  ...args.fields,
})

function webExtrasOf(entry: TranscriptEntry): Partial<NoticeFields> {
  switch (entry.kind) {
    case EEntryKind.BackgroundShellEnded:
    case EEntryKind.ServiceEnded:
    case EEntryKind.BackgroundShellAwaitingInput:
    case EEntryKind.BackgroundShellStillRunning:
      return { emptyNote: PRINTED_NOTHING }
    case EEntryKind.BackgroundShellMatched:
      return { emptyNote: MATCHED_NOTHING }
    case EEntryKind.PodOom:
      return { action: ENoticeAction.ChangePodSize }
    case EEntryKind.SystemContext:
      return {
        contexts: entry.items.map((item) => ({
          id: item.key,
          label: item.label,
          content: item.content,
          superseded: item.superseded,
          removed: item.removed,
        })),
      }
    default:
      return {}
  }
}

function fieldsOf(entry: TranscriptEntry): NoticeFields | null {
  if (entry.kind === EEntryKind.SandboxWake) return wakeNoticeFieldsOf(entry)
  const notice = entryNoticeOf(entry)
  return notice === null ? null : { ...notice, ...webExtrasOf(entry) }
}

const FAILED_NOTE = 'failed'

const attentionOf = (count: number): string =>
  count === 0 ? '' : `, ${count} ${count === 1 ? 'needs' : 'need'} attention`

export function prNoticeItemOf(entries: PrEventEntry[]): NoticeItem | null {
  const [first] = entries
  if (first === undefined) return null
  if (entries.length === 1) return noticeItemOf(first)
  const failedCount = entries.filter((entry) => entry.failed).length
  return noticeOf({
    id: first.key,
    fields: {
      title: `PR #${first.prNumber}: ${entries.length} updates${attentionOf(failedCount)}`,
      body: '',
      tone: noticeToneOfFailed(failedCount > 0),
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
  const fields = fieldsOf(entry)
  return fields === null ? null : noticeOf({ id: entry.key, fields })
}
