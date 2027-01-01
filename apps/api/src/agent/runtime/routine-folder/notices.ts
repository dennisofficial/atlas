import { ATLAS_ROUTINE_DIR_ENV } from '@dltech/atlas-core'
import type { BootNotice } from '@dltech/atlas-host'
import {
  FOLDER_NOTES_FILE,
  FOLDER_NOTES_MAX_BYTES,
  type FolderProblem,
  type FolderSyncResult,
} from '@dltech/atlas-protocol'

export const ROUTINE_NOTES_SLOT = 'routine-notes'
export const ROUTINE_FOLDER_SLOT = 'routine-folder'

const PROBLEMS_SHOWN = 20

const linesOf = (args: { lines: readonly string[] }): string => {
  const shown = args.lines.slice(0, PROBLEMS_SHOWN)
  const left = args.lines.length - shown.length
  return [...shown, ...(left > 0 ? [`- and ${left} more`] : [])].join('\n')
}

const problemLine = ({ path, reason }: FolderProblem): string => `- ${path}: ${reason}`

const conflictsNoteOf = (answer: FolderSyncResult): readonly string[] => {
  if (answer.conflicts.length === 0) return []
  const lines = answer.conflicts.map(
    ({ path, other }) => `- ${path}: the version of the other run is ${other}`,
  )
  return [
    `Another run of this routine changed the same files in $${ATLAS_ROUTINE_DIR_ENV}. Both versions are kept. Merge each pair into the first file, then delete the other file.\n${linesOf({ lines })}`,
  ]
}

const unsavedNoteOf = (answer: FolderSyncResult): readonly string[] =>
  answer.unsaved.length === 0
    ? []
    : [
        `These files in $${ATLAS_ROUTINE_DIR_ENV} are not in step with the saved folder:\n${linesOf({ lines: answer.unsaved.map(problemLine) })}`,
      ]

const failureNoteOf = ({ failure }: FolderSyncResult): readonly string[] =>
  failure === null
    ? []
    : [
        `Atlas could not read the saved folder, so $${ATLAS_ROUTINE_DIR_ENV} can miss files or hold old versions (${failure}). Atlas keeps trying. Nothing saved is lost.`,
      ]

const notesOf = (notes: string): string => {
  const cut = Buffer.byteLength(notes) >= FOLDER_NOTES_MAX_BYTES
  return [
    `Notes from earlier runs of this routine ($${ATLAS_ROUTINE_DIR_ENV}/${FOLDER_NOTES_FILE}):`,
    notes,
    ...(cut ? ['The file is longer. Read the rest from disk, and shorten it.'] : []),
  ].join('\n\n')
}

export const routineFolderNoticesOf = (answer: FolderSyncResult): readonly BootNotice[] => {
  const status = [
    ...failureNoteOf(answer),
    ...conflictsNoteOf(answer),
    ...unsavedNoteOf(answer),
  ].join('\n\n')
  const notes = answer.notes?.trim() ?? ''
  return [
    ...(notes === '' ? [] : [{ slot: ROUTINE_NOTES_SLOT, content: notesOf(notes) }]),
    { slot: ROUTINE_FOLDER_SLOT, content: status },
  ]
}
