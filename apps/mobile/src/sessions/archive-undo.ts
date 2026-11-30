export const ARCHIVE_UNDO_MS = 8000

export type TUndoEntry = { id: string; title: string }

export interface IArchiveUndo<Entry extends TUndoEntry> {
  entry: Entry
  reopens: boolean
  until: number
}

export const archiveUndoOf = <Entry extends TUndoEntry>({
  entry,
  reopens,
  now,
}: {
  entry: Entry
  reopens: boolean
  now: number
}): IArchiveUndo<Entry> => ({ entry, reopens, until: now + ARCHIVE_UNDO_MS })

export const undoRemainingMsOf = ({
  undo,
  now,
}: {
  undo: IArchiveUndo<TUndoEntry>
  now: number
}): number => Math.max(0, undo.until - now)

export const undoAfterRestoreOf = <Entry extends TUndoEntry>({
  undo,
  sessionId,
}: {
  undo: IArchiveUndo<Entry> | null
  sessionId: string
}): IArchiveUndo<Entry> | null => (undo?.entry.id === sessionId ? null : undo)
