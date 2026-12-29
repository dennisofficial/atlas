import {
  EEntryKind,
  eventIdOfEntryKey,
  type OperatorSaidEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'
import {
  applyDiagramRepairs,
  repairsForMessage,
  type DiagramRepairsByMessage,
} from '@dltech/atlas-core'

import type { TranscriptItem } from './transcript-item-types'
import { ETranscriptKind } from './transcript-kind'
import { noticeItemOf } from './transcript-notices'

export type SessionNameOf = (sessionId: string) => string | undefined

const senderLabelOf = (args: {
  entry: Extract<TranscriptEntry, { kind: EEntryKind.AgentSaid }>
  sessionNameOf: SessionNameOf | undefined
}): string => {
  const sessionId = args.entry.senderSessionId
  if (sessionId === null) return `From ${args.entry.sender}`
  const name = args.sessionNameOf?.(sessionId)?.trim()
  return name === undefined || name === '' ? 'From another session' : `From ${name}`
}

function userItemOf(entry: OperatorSaidEntry): TranscriptItem | null {
  if (entry.attachments.length === 0 && entry.text.trim().length === 0) return null
  return {
    kind: ETranscriptKind.User,
    id: entry.key,
    text: entry.text,
    ...(entry.steer ? { steer: true as const } : {}),
    ...(entry.attachments.length === 0 ? {} : { attachments: entry.attachments }),
    ...(entry.command === undefined ? {} : { command: entry.command }),
    ...(entry.clientId === undefined ? {} : { clientId: entry.clientId }),
  }
}

export function textItemOf(args: {
  entry: TranscriptEntry
  fastEvents: ReadonlySet<string>
  repairs: DiagramRepairsByMessage
  sessionNameOf?: SessionNameOf | undefined
}): TranscriptItem | null {
  const { entry, fastEvents } = args
  switch (entry.kind) {
    case EEntryKind.OperatorSaid:
      return userItemOf(entry)
    case EEntryKind.AgentSaid:
      return {
        kind: ETranscriptKind.Agent,
        id: entry.key,
        text: entry.text,
        streaming: false,
        sender: senderLabelOf({ entry, sessionNameOf: args.sessionNameOf }),
        ...(entry.attachments.length === 0 ? {} : { attachments: entry.attachments }),
      }
    case EEntryKind.ModelSaid: {
      const attachments = entry.attachments ?? []
      if (entry.muted || (entry.text.trim().length === 0 && attachments.length === 0)) return null
      return {
        kind: ETranscriptKind.Agent,
        id: entry.key,
        text: applyDiagramRepairs({
          text: entry.text,
          repairs: repairsForMessage({
            byMessage: args.repairs,
            messageId: eventIdOfEntryKey(entry.key),
          }),
        }),
        streaming: entry.streaming,
        ...(fastEvents.has(eventIdOfEntryKey(entry.key)) ? { fast: true as const } : {}),
        ...(entry.stopped === true ? { stopped: true as const } : {}),
        ...(attachments.length === 0 ? {} : { attachments }),
      }
    }
    case EEntryKind.SignIn:
      return {
        kind: ETranscriptKind.SignIn,
        id: entry.key,
        text: entry.text,
        subject: entry.subject,
        title: entry.title,
        sessionId: entry.sessionId,
        url: entry.url,
        ...(entry.result === undefined ? {} : { result: entry.result }),
        ...(entry.reason === undefined ? {} : { reason: entry.reason }),
      }
    case EEntryKind.OperatorRequest:
      return {
        kind: ETranscriptKind.Request,
        id: entry.key,
        text: entry.text,
        callId: entry.callId,
        prompt: entry.prompt,
        state: entry.state,
        ...(entry.shellId === undefined ? {} : { shellId: entry.shellId }),
        ...(entry.path === undefined ? {} : { path: entry.path }),
        ...(entry.bytes === undefined ? {} : { bytes: entry.bytes }),
        ...(entry.reason === undefined ? {} : { reason: entry.reason }),
      }
    case EEntryKind.Rotated:
      return {
        kind: ETranscriptKind.Rotation,
        id: entry.key,
        text: entry.text,
        handoff: entry.handoff,
        ...(entry.instructions === undefined ? {} : { instructions: entry.instructions }),
      }
    case EEntryKind.ModelThought:
      return entry.text.trim().length === 0
        ? null
        : {
            kind: ETranscriptKind.Thought,
            id: entry.key,
            text: entry.text,
            streaming: entry.streaming,
            heldOpen: entry.heldOpen,
            ...(entry.stopped === true ? { stopped: true as const } : {}),
          }
    default:
      return noticeItemOf(entry)
  }
}
