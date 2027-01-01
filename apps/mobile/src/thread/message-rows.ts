import { type Attachment, isTeammateType } from '@dltech/atlas-core'
import {
  type AgentSaidEntry,
  EEntryKind,
  type ModelSaidEntry,
  type OperatorSaidEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { EMessageAuthor, ERowKind, type MessageRow, type SessionNameOf } from './row-types'

export type SaidEntry = OperatorSaidEntry | AgentSaidEntry | ModelSaidEntry

type Stamp = string | undefined

export const senderLabelOf = (args: {
  row: MessageRow
  sessionNameOf?: SessionNameOf | undefined
}): string | undefined => {
  if (args.row.caption !== undefined) return args.row.caption
  const senderSessionId = args.row.senderSessionId
  if (senderSessionId === undefined) return undefined
  if (senderSessionId === null) return `From ${args.row.sender ?? 'another session'}`
  const name = args.sessionNameOf?.(senderSessionId)?.trim()
  return `From ${name === undefined || name.length === 0 ? 'another session' : name}`
}

const isEmpty = (said: { text: string; attachments: readonly Attachment[] }): boolean =>
  said.text.trim().length === 0 && said.attachments.length === 0

export const teammateRowOf = (args: { entry: TranscriptEntry; at: Stamp }): MessageRow | null => {
  const { entry } = args
  if (entry.kind !== EEntryKind.AgentReported && entry.kind !== EEntryKind.AgentEnded) return null
  if (!isTeammateType(entry.agentType)) return null
  if (entry.kind === EEntryKind.AgentEnded && entry.failed) return null
  if (isEmpty({ text: entry.report, attachments: entry.attachments })) return null
  return {
    kind: ERowKind.Message,
    id: entry.key,
    at: args.at,
    author: EMessageAuthor.Atlas,
    text: entry.report,
    streaming: false,
    steer: false,
    attachments: entry.attachments,
    report: true,
    caption: entry.caption,
  }
}

const operatorRowOf = (args: { entry: OperatorSaidEntry; at: Stamp }): MessageRow | null => {
  const { entry } = args
  if (isEmpty(entry)) return null
  return {
    kind: ERowKind.Message,
    id: entry.key,
    at: args.at,
    author: EMessageAuthor.You,
    text: entry.text,
    streaming: false,
    steer: entry.steer,
    attachments: entry.attachments,
    ...(entry.command === undefined
      ? {}
      : { command: { text: entry.command.text, name: entry.command.name } }),
  }
}

const agentRowOf = (args: { entry: AgentSaidEntry; at: Stamp }): MessageRow | null => {
  const { entry } = args
  if (isEmpty(entry)) return null
  return {
    kind: ERowKind.Message,
    id: entry.key,
    at: args.at,
    author: EMessageAuthor.Atlas,
    text: entry.text,
    streaming: false,
    steer: false,
    attachments: entry.attachments,
    report: true,
    sender: entry.sender,
    senderSessionId: entry.senderSessionId,
  }
}

const replyRowOf = (args: { entry: ModelSaidEntry; at: Stamp }): MessageRow | null => {
  const { entry } = args
  const attachments = entry.attachments ?? []
  if (entry.muted || isEmpty({ text: entry.text, attachments })) return null
  return {
    kind: ERowKind.Message,
    id: entry.key,
    at: args.at,
    author: EMessageAuthor.Atlas,
    text: entry.text,
    streaming: entry.streaming,
    ...(entry.stopped === true ? { stopped: true as const } : {}),
    steer: false,
    attachments,
  }
}

export const saidRowOf = (args: { entry: SaidEntry; at: Stamp }): MessageRow | null => {
  const { entry, at } = args
  switch (entry.kind) {
    case EEntryKind.OperatorSaid:
      return operatorRowOf({ entry, at })
    case EEntryKind.AgentSaid:
      return agentRowOf({ entry, at })
    case EEntryKind.ModelSaid:
      return replyRowOf({ entry, at })
  }
}
