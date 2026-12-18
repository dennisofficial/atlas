import { EBackgroundRow, eventIdOfEntryKey } from '@dltech/atlas-client/transcript'

import { EMessageAuthor, ERowKind, type ThreadRow } from './row-types'

export const isSettledNotice = (row: ThreadRow): boolean =>
  row.kind === ERowKind.Notice && row.shellEnded === true

export const backgroundKindOf = (args: {
  row: ThreadRow
  answerIds: ReadonlySet<string>
}): EBackgroundRow => {
  const { row } = args
  if (row.kind === ERowKind.Work || row.kind === ERowKind.Images) return EBackgroundRow.Work
  if (row.kind === ERowKind.Notice) {
    return row.shellEnded === true ? EBackgroundRow.Settled : EBackgroundRow.Boundary
  }
  if (row.kind !== ERowKind.Message) return EBackgroundRow.Boundary
  if (row.author === EMessageAuthor.You) return EBackgroundRow.Boundary
  if (row.report === true) return EBackgroundRow.Boundary
  if (row.senderSessionId !== undefined) return EBackgroundRow.Boundary
  return args.answerIds.has(eventIdOfEntryKey(row.id))
    ? EBackgroundRow.Answer
    : EBackgroundRow.Message
}
