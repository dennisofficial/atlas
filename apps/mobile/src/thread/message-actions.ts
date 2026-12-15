import {
  REWIND_SCOPE_LABELS,
  REWIND_SCOPES_IN_ORDER,
  type ERewindScope,
  type SummariseReach,
} from '@dltech/atlas-core'
import { eventIdOfEntryKey } from '@dltech/atlas-client/transcript'
import type { RewindKillRow } from '@dltech/atlas-client/session'

import { EMessageAuthor, type MessageRow } from './rows'

export enum EMessageAction {
  Edit = 'edit',
  Copy = 'copy',
  ReadAloud = 'read-aloud',
  Rewind = 'rewind',
  Summarise = 'summarise',
  Remove = 'remove',
}

export type QueuedMessageActions = {
  onEdit: () => void
  onRemove: () => void
}

export type MessageActionHandlers = {
  rewindPoints: ReadonlySet<string>
  summarisePoints: ReadonlyMap<string, SummariseReach>
  onRewind: (row: MessageRow) => void
  onSummarise: (row: MessageRow) => void
}

export const REWIND_CONFIRM_TITLE = 'Rewind to this message?'

export const REWIND_CONFIRM_DESCRIPTION =
  'Rewinding stops everything started after this message. Chat only leaves the files as they are.'

export type RewindChoice = { scope: ERewindScope; label: string }

export const rewindChoices = (): readonly RewindChoice[] =>
  REWIND_SCOPES_IN_ORDER.map((scope) => ({ scope, label: REWIND_SCOPE_LABELS[scope] }))

const KILL_KIND_LABEL: Record<RewindKillRow['kind'], string> = {
  shell: 'Shell',
  service: 'Service',
}

const killLineOf = (kill: RewindKillRow): string => `${KILL_KIND_LABEL[kill.kind]}: ${kill.label}`

export const rewindConfirmOf = (
  kills: readonly RewindKillRow[],
): { title: string; message: string } => {
  const lines = kills.map(killLineOf)
  const body =
    lines.length === 0 ? [REWIND_CONFIRM_DESCRIPTION] : [REWIND_CONFIRM_DESCRIPTION, '', ...lines]
  return { title: REWIND_CONFIRM_TITLE, message: body.join('\n') }
}

export const messageActionLabelOf = (action: EMessageAction): string => {
  if (action === EMessageAction.Edit) return 'Edit'
  if (action === EMessageAction.Copy) return 'Copy'
  if (action === EMessageAction.ReadAloud) return 'Read aloud'
  if (action === EMessageAction.Rewind) return 'Rewind to here'
  if (action === EMessageAction.Remove) return 'Remove'
  return 'Summarise up to here'
}

const queuedActionsOf = (args: {
  row: MessageRow
  withdrawable: boolean
}): readonly EMessageAction[] => {
  const copy = args.row.text.trim().length > 0 ? [EMessageAction.Copy] : []
  if (!args.withdrawable) return copy
  return [EMessageAction.Edit, ...copy, EMessageAction.Remove]
}

export const messageActionsOf = (args: {
  row: MessageRow
  queued: boolean
  withdrawable?: boolean | undefined
  readAloud?: boolean | undefined
  rewindPoints: ReadonlySet<string> | undefined
  summarisePoints: ReadonlyMap<string, SummariseReach> | undefined
}): readonly EMessageAction[] => {
  const { row } = args
  if (row.staged === true || row.command !== undefined) return []
  if (args.queued) {
    if (row.author === EMessageAuthor.Atlas) return []
    return queuedActionsOf({ row, withdrawable: args.withdrawable === true })
  }
  if (row.author === EMessageAuthor.Atlas) {
    if (row.streaming) return []
    return args.readAloud === true
      ? [EMessageAction.Copy, EMessageAction.ReadAloud]
      : [EMessageAction.Copy]
  }
  if (row.text.trim().length === 0) return []
  const eventId = eventIdOfEntryKey(row.id)
  return [
    EMessageAction.Copy,
    ...(args.rewindPoints?.has(eventId) === true ? [EMessageAction.Rewind] : []),
    ...(args.summarisePoints?.has(eventId) === true ? [EMessageAction.Summarise] : []),
  ]
}
