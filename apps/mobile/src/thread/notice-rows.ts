import { type Attachment } from '@dltech/atlas-core'
import {
  EEntryKind,
  type PodStartFacts,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { type NoticeFields, noticeFieldsOf } from './notice-fields'
import { ERowKind, type NoticeRow } from './row-types'

const isBlank = (fields: { title: string; body: string }): boolean =>
  fields.title.trim().length === 0 && fields.body.trim().length === 0

const reportAttachmentsOf = (entry: TranscriptEntry): { attachments?: readonly Attachment[] } => {
  if (entry.kind !== EEntryKind.AgentReported && entry.kind !== EEntryKind.AgentEnded) return {}
  return entry.attachments.length === 0 ? {} : { attachments: entry.attachments }
}

const noticeOf = (args: {
  id: string
  at: string | undefined
  fields: NoticeFields
  attachments?: readonly Attachment[] | undefined
}): NoticeRow => ({
  kind: ERowKind.Notice,
  id: args.id,
  at: args.at,
  title: args.fields.title,
  body: args.fields.body,
  tone: args.fields.tone,
  ...(args.fields.working === undefined ? {} : { working: true as const }),
  ...(args.fields.copyText === undefined ? {} : { copyText: args.fields.copyText }),
  ...(args.fields.retry === undefined ? {} : { retry: true as const }),
  ...(args.fields.replacePod === undefined ? {} : { replacePod: true as const }),
  ...(args.attachments === undefined ? {} : { attachments: args.attachments }),
  ...(args.fields.files === undefined ? {} : { files: args.fields.files }),
})

export const noticeRowOf = (args: {
  entry: TranscriptEntry
  now: number
  at: string | undefined
  pod?: PodStartFacts | undefined
  latest?: boolean | undefined
}): NoticeRow | null => {
  const fields = noticeFieldsOf({
    entry: args.entry,
    now: args.now,
    ...(args.pod === undefined ? {} : { pod: args.pod }),
    latest: args.latest === true,
  })
  const { attachments } = reportAttachmentsOf(args.entry)
  if (fields === null) return null
  if (isBlank(fields) && attachments === undefined) return null
  return noticeOf({ id: args.entry.key, at: args.at, fields, attachments })
}
